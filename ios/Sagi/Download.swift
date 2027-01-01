import CryptoKit
import Foundation

/// Gets Qwen once. The file has a fixed version and is checked before it is used.
@MainActor final class Download: NSObject, ObservableObject, URLSessionDownloadDelegate {
  static let url = URL(string: "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf")!, size: Int64 = 1_280_835_840, sum = "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223"
  static var file: URL { ProcessInfo.processInfo.environment["SAGI_MODEL"].map { URL(filePath: $0) } ?? Store.folder.appending(path: "qwen3.5-2b.gguf") }
  @Published var part = 0.0; @Published var state = ""; @Published var busy = false; @Published var ready = FileManager.default.fileExists(atPath: Download.file.path)
  private var session: URLSession!, task: URLSessionDownloadTask?, resume: Data?
  override init() { super.init(); let c = URLSessionConfiguration.default; c.waitsForConnectivity = true; c.timeoutIntervalForResource = 86400; session = URLSession(configuration: c, delegate: self, delegateQueue: nil) }
  func start() { if busy || ready { return }; let v = try? Store.folder.resourceValues(forKeys: [.volumeAvailableCapacityForImportantUsageKey]); if let f = v?.volumeAvailableCapacityForImportantUsage, f < Self.size + 500_000_000 { state = "There is not enough free space. Sagi needs 2 GB."; return }
    busy = true; state = "Downloading"; task = resume.map { session.downloadTask(withResumeData: $0) } ?? session.downloadTask(with: Self.url); resume = nil; task?.resume() }
  func pause() { task?.cancel { d in Task { @MainActor in self.resume = d; self.busy = false; self.state = "Paused" } } }
  nonisolated func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didWriteData: Int64, totalBytesWritten n: Int64, totalBytesExpectedToWrite: Int64) { Task { @MainActor in self.part = Double(n) / Double(Self.size) } }
  nonisolated func urlSession(_ s: URLSession, downloadTask t: URLSessionDownloadTask, didFinishDownloadingTo l: URL) {
    let to = Store.folder.appending(path: "check.gguf"); try? FileManager.default.removeItem(at: to)
    do { try FileManager.default.moveItem(at: l, to: to) } catch { Task { @MainActor in self.busy = false; self.state = "Sagi could not save the download. Check free space and try again." }; return }
    Task { @MainActor in self.state = "Checking the file" }
    var h = SHA256(), good = false
    do { let f = try FileHandle(forReadingFrom: to); defer { try? f.close() }; while true { let d = try f.read(upToCount: 1 << 22) ?? Data(); if d.isEmpty { break }; h.update(data: d) }; good = h.finalize().map { String(format: "%02x", $0) }.joined() == Self.sum } catch { good = false }
    var saved = false
    if good { try? FileManager.default.removeItem(at: Self.fixed); do { try FileManager.default.moveItem(at: to, to: Self.fixed); saved = true } catch { saved = false }; if saved { var u = Self.fixed; var v = URLResourceValues(); v.isExcludedFromBackup = true; try? u.setResourceValues(v) } else { try? FileManager.default.removeItem(at: to) } } else { try? FileManager.default.removeItem(at: to) }
    Task { @MainActor in self.busy = false; self.ready = saved; self.state = saved ? "" : (good ? "Sagi could not save the download. Check free space and try again." : "The download was damaged. Please try again.") }
  }
  nonisolated static let fixed = URL.applicationSupportDirectory.appending(path: "Sagi/qwen3.5-2b.gguf")
  nonisolated func urlSession(_ s: URLSession, task t: URLSessionTask, didCompleteWithError e: Error?) { guard let e = e as NSError?, e.code != NSURLErrorCancelled else { return }; let d = e.userInfo[NSURLSessionDownloadTaskResumeData] as? Data; Task { @MainActor in self.resume = d; self.busy = false; self.state = "The download stopped. Check your internet and press Go on." } }
}
