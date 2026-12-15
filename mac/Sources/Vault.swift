import Foundation
import CryptoKit
import Security
import Darwin

// The local login Keychain works with a personal, ad-hoc signed Mac build.
// There is no sync, key file, hardcoded key, or plaintext fallback.
enum VaultError: Error { case unavailable, invalid, unsafePath }

final class Vault {
    let url: URL
    private let provider: (Bool) throws -> SymmetricKey
    private var cached: SymmetricKey?
    private let limit = 16 * 1024 * 1024

    init(url: URL, provider: @escaping (Bool) throws -> SymmetricKey = Vault.localKey) {
        self.url = url
        self.provider = provider
    }

    static func localKey(create: Bool) throws -> SymmetricKey {
        try keychainKey(account: "dictionary-v1", create: create)
    }

    static func keychainKey(account: String, create: Bool) throws -> SymmetricKey {
        let item: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: "com.duotype.inputmethod.DuoType.local",
            kSecAttrAccount as String: account,
            kSecAttrSynchronizable as String: false
        ]
        var query = item
        query[kSecReturnData as String] = true
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecSuccess, let data = result as? Data, data.count == 32 {
            return SymmetricKey(data: data)
        }
        guard create && status == errSecItemNotFound else { throw VaultError.unavailable }
        let key = SymmetricKey(size: .bits256)
        var addition = item
        addition[kSecValueData as String] = key.withUnsafeBytes { Data($0) }
        guard SecItemAdd(addition as CFDictionary, nil) == errSecSuccess else { throw VaultError.unavailable }
        return key
    }

    private func key(create: Bool) throws -> SymmetricKey {
        if let cached { return cached }
        let value = try provider(create)
        cached = value
        return value
    }

    private func prepareFolder() throws {
        var dir = url.deletingLastPathComponent()
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true,
                                                attributes: [.posixPermissions: 0o700])
        guard try dir.resourceValues(forKeys: [.volumeIsLocalKey]).volumeIsLocal == true else {
            throw VaultError.unsafePath
        }
        let fd = open(dir.path, O_RDONLY | O_DIRECTORY | O_NOFOLLOW)
        guard fd >= 0 else { throw VaultError.unsafePath }
        defer { close(fd) }
        guard fchmod(fd, 0o700) == 0 else { throw VaultError.unsafePath }
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try dir.setResourceValues(values)
    }

    private func read(_ file: URL) throws -> Data? {
        let fd = open(file.path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK)
        if fd < 0 && errno == ENOENT { return nil }
        guard fd >= 0 else { throw VaultError.unsafePath }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        defer { try? handle.close() }
        var info = stat()
        guard fstat(fd, &info) == 0, (info.st_mode & S_IFMT) == S_IFREG,
              info.st_size <= limit, let data = try handle.read(upToCount: limit + 1),
              data.count == info.st_size else { throw VaultError.invalid }
        return data
    }

    private func openBox(_ data: Data, purpose: String) throws -> String {
        let box = try AES.GCM.SealedBox(combined: data)
        let clear = try AES.GCM.open(box, using: key(create: false), authenticating: Data(purpose.utf8))
        guard let text = String(data: clear, encoding: .utf8) else { throw VaultError.invalid }
        return text
    }

    func load() throws -> String? {
        try prepareFolder()
        guard let data = try read(url) else { return nil }
        return try openBox(data, purpose: "DuoType.profile.1")
    }

    func save(_ json: String, backup: Bool = false) throws {
        try prepareFolder()
        let purpose = backup ? "DuoType.words.1" : "DuoType.profile.1"
        let box = try AES.GCM.seal(Data(json.utf8), using: key(create: true), authenticating: Data(purpose.utf8))
        guard let data = box.combined, data.count <= limit else { throw VaultError.invalid }
        let dir = url.deletingLastPathComponent()
        let dest = backup ? dir.appendingPathComponent("words.duotype") : url
        let tmp = dir.appendingPathComponent(UUID().uuidString)
        let fd = open(tmp.path, O_WRONLY | O_CREAT | O_EXCL | O_NOFOLLOW, 0o600)
        guard fd >= 0 else { throw VaultError.unavailable }
        defer { unlink(tmp.path) }
        let handle = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        try handle.write(contentsOf: data)
        try handle.synchronize()
        try handle.close()
        guard rename(tmp.path, dest.path) == 0 else { throw VaultError.unavailable }
    }

    func importWords() throws -> String {
        let dir = url.deletingLastPathComponent()
        if let data = try read(dir.appendingPathComponent("import.json")) {
            guard data.count <= 4*1024*1024, let text = String(data: data, encoding: .utf8) else { throw VaultError.invalid }
            return text
        }
        guard let data = try read(dir.appendingPathComponent("words.duotype")) else { throw VaultError.invalid }
        return try openBox(data, purpose: "DuoType.words.1")
    }
}
