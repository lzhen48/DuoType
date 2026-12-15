// Draws DuoType's menu-bar input source icon (a template image) into a TIFF.
// Usage: make-icon <output.tiff>
import Cocoa

let out = URL(fileURLWithPath: CommandLine.arguments[1])
var reps: [NSBitmapImageRep] = []
for scale in [1, 2] {
    let side = 16 * scale
    let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: side, pixelsHigh: side, bitsPerSample: 8,
                               samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                               bytesPerRow: 0, bitsPerPixel: 0)!
    rep.size = NSSize(width: 16, height: 16)
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    let box = NSBezierPath(roundedRect: NSRect(x: 0.5, y: 0.5, width: 15, height: 15), xRadius: 3.5, yRadius: 3.5)
    NSColor.black.setStroke()
    box.lineWidth = 1.2
    box.stroke()
    let text = "双" as NSString
    let attrs: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 11, weight: .semibold), .foregroundColor: NSColor.black]
    let size = text.size(withAttributes: attrs)
    text.draw(at: NSPoint(x: (16 - size.width) / 2, y: (16 - size.height) / 2 + 0.5), withAttributes: attrs)
    NSGraphicsContext.restoreGraphicsState()
    reps.append(rep)
}
let image = NSImage(size: NSSize(width: 16, height: 16))
reps.forEach(image.addRepresentation)
try! image.tiffRepresentation!.write(to: out)
