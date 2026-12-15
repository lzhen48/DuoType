import Cocoa

/// What the candidate window shows.
struct CandidateModel {
    var items: [String] = []
    var highlighted: Int?
    var note = ""
    var page = 0
    var pages = 0
    var expanded = false
    var isEmpty: Bool { items.isEmpty && note.isEmpty }
}

/// A small floating window under the text cursor, laid out like the browser preview:
/// three candidates in a row, nine in a 3×3 grid when expanded.
final class CandidatePanel: NSPanel {
    private let grid = CandidateView()
    var onPick: ((Int) -> Void)? {
        get { grid.onPick }
        set { grid.onPick = newValue }
    }

    init() {
        super.init(contentRect: NSRect(x: 0, y: 0, width: 200, height: 60),
                   styleMask: [.borderless, .nonactivatingPanel], backing: .buffered, defer: true)
        level = .popUpMenu
        isOpaque = false
        backgroundColor = .clear
        hasShadow = true
        hidesOnDeactivate = false
        becomesKeyOnlyIfNeeded = true
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle]
        contentView = grid
    }

    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    /// Shows the model next to `caret`, a rectangle in screen coordinates around the composition.
    func show(_ model: CandidateModel, near caret: NSRect) {
        guard !model.isEmpty else { hide(); return }
        let size = grid.update(model)
        let screen = NSScreen.screens.first { $0.frame.intersects(caret) } ?? NSScreen.main
        let bounds = screen?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        var origin = NSPoint(x: caret.minX, y: caret.minY - size.height - 4)
        if origin.y < bounds.minY { origin.y = caret.maxY + 4 }
        origin.x = max(bounds.minX + 4, min(origin.x, bounds.maxX - size.width - 4))
        origin.y = max(bounds.minY, min(origin.y, bounds.maxY - size.height))
        setFrame(NSRect(origin: origin, size: size), display: true)
        orderFrontRegardless()
    }

    func hide() { orderOut(nil); onPick = nil; _ = grid.update(CandidateModel()) }
}

final class CandidateView: NSView {
    var onPick: ((Int) -> Void)?
    private var model = CandidateModel()
    private var cells: [NSRect] = []

    private let pad: CGFloat = 8
    private let captionHeight: CGFloat = 18
    private let rowHeight: CGFloat = 30
    private let textFont = NSFont.systemFont(ofSize: 16)
    private let digitFont = NSFont.monospacedDigitSystemFont(ofSize: 11, weight: .regular)
    private let noteFont = NSFont.systemFont(ofSize: 11)

    override var isFlipped: Bool { true }

    /// Lays out the model and returns the window size it needs.
    func update(_ model: CandidateModel) -> NSSize {
        self.model = model
        cells = []
        let columns = 3
        let widest = model.items.map { ($0 as NSString).size(withAttributes: [.font: textFont]).width }.max() ?? 0
        let cellWidth = min(260, max(64, ceil(widest) + 34))
        let rows = (model.items.count + columns - 1) / columns
        var y = pad + captionHeight
        for row in 0..<rows {
            for col in 0..<columns where row * columns + col < model.items.count {
                cells.append(NSRect(x: pad + CGFloat(col) * cellWidth, y: y, width: cellWidth - 4, height: rowHeight - 2))
            }
            y += rowHeight
        }
        let noteWidth = (caption as NSString).size(withAttributes: [.font: noteFont]).width + 70
        let width = max(model.items.isEmpty ? 0 : CGFloat(min(columns, model.items.count)) * cellWidth, noteWidth, 180) + pad * 2
        let height = y + pad - (rows == 0 ? 4 : 0)
        let size = NSSize(width: ceil(width), height: ceil(height))
        setFrameSize(size)
        needsDisplay = true
        return size
    }

    private var caption: String {
        if !model.note.isEmpty { return model.note }
        return model.items.isEmpty ? "" : (model.expanded ? "方向键移动 · 数字选词" : "方向键展开 · 数字选词")
    }

    override func draw(_ dirtyRect: NSRect) {
        let back = NSBezierPath(roundedRect: bounds.insetBy(dx: 0.5, dy: 0.5), xRadius: 9, yRadius: 9)
        NSColor.windowBackgroundColor.withAlphaComponent(0.98).setFill()
        back.fill()
        NSColor.separatorColor.setStroke()
        back.lineWidth = 1
        back.stroke()

        let secondary: [NSAttributedString.Key: Any] = [.font: noteFont, .foregroundColor: NSColor.secondaryLabelColor]
        (caption as NSString).draw(at: NSPoint(x: pad + 2, y: pad), withAttributes: secondary)
        if model.pages > 1 {
            let text = "\(model.page + 1) / \(model.pages)" as NSString
            let w = text.size(withAttributes: secondary).width
            text.draw(at: NSPoint(x: bounds.width - pad - w - 2, y: pad), withAttributes: secondary)
        }

        for (i, rect) in cells.enumerated() {
            let on = i == model.highlighted
            if on {
                NSColor.controlAccentColor.setFill()
                NSBezierPath(roundedRect: rect, xRadius: 5, yRadius: 5).fill()
            }
            let digitColor = on ? NSColor.white.withAlphaComponent(0.85) : NSColor.tertiaryLabelColor
            let textColor = on ? NSColor.white : NSColor.labelColor
            let digit = "\(i + 1)" as NSString
            digit.draw(at: NSPoint(x: rect.minX + 7, y: rect.minY + 8), withAttributes: [.font: digitFont, .foregroundColor: digitColor])
            let word = model.items[i] as NSString
            let style = NSMutableParagraphStyle()
            style.lineBreakMode = .byTruncatingTail
            word.draw(in: NSRect(x: rect.minX + 21, y: rect.minY + 4, width: rect.width - 25, height: rect.height - 4),
                      withAttributes: [.font: textFont, .foregroundColor: textColor, .paragraphStyle: style])
        }
    }

    override func mouseDown(with event: NSEvent) {
        let p = convert(event.locationInWindow, from: nil)
        if let i = cells.firstIndex(where: { $0.contains(p) }) { onPick?(i) }
    }

    override func acceptsFirstMouse(for event: NSEvent?) -> Bool { true }
}
