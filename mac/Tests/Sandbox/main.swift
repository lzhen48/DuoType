// Test-only executable. Never linked into the IME. No external hosts, DNS or payloads.
import Foundation
import CryptoKit
import Security
import Darwin

func denied(_ type: Int32) -> Bool {
    let fd = socket(AF_INET, type, 0)
    if fd < 0 { return errno == EPERM || errno == EACCES }
    defer { close(fd) }
    var addr = sockaddr_in()
    addr.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
    addr.sin_family = sa_family_t(AF_INET)
    addr.sin_port = UInt16(1).bigEndian
    addr.sin_addr.s_addr = INADDR_LOOPBACK.bigEndian
    return withUnsafePointer(to: &addr) { ptr in
        ptr.withMemoryRebound(to: sockaddr.self, capacity: 1) {
            connect(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) == -1 && (errno == EPERM || errno == EACCES)
        }
    }
}

func keychainTest() throws {
    let account = "test-" + UUID().uuidString
    let first = try Vault.keychainKey(account: account, create: true)
    let item: [String: Any] = [
        kSecClass as String: kSecClassGenericPassword,
        kSecAttrService as String: "com.duotype.inputmethod.DuoType.local",
        kSecAttrAccount as String: account,
        kSecAttrSynchronizable as String: false
    ]
    defer {
        if SecItemDelete(item as CFDictionary) != errSecSuccess { print("Test key cleanup failed"); exit(2) }
    }
    let second = try Vault.keychainKey(account: account, create: false)
    guard first == second else { throw VaultError.invalid }
    let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
    let dir = base.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: dir) }
    let file = dir.appendingPathComponent("profile.duotype")
    try Vault(url: file) { _ in first }.save("fixture")
    let restored = try Vault(url: file) { _ in second }.load()
    guard restored == "fixture" else { throw VaultError.invalid }
}
let tcp = denied(SOCK_STREAM), udp = denied(SOCK_DGRAM)
print("Sandbox denied loopback TCP: \(tcp), UDP: \(udp)")
guard tcp && udp else { exit(1) }
do { try keychainTest() } catch { print("Test Keychain unavailable"); exit(1) }
print("Disposable local Keychain round trip passed")
