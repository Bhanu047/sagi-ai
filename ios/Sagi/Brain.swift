import Foundation
import llama

/// Qwen, running inside the phone. Everything here happens on one background queue.
final class Brain: @unchecked Sendable {
  enum Trouble: LocalizedError { case load, full, engine
    var errorDescription: String? { switch self { case .load: return "The AI could not start. Close other apps and try again."; case .full: return "This chat is too long now. Please start a new one."; case .engine: return "The AI stopped. Please try again." } } }
  private let queue = DispatchQueue(label: "sagi.brain", qos: .userInitiated)
  private var model: OpaquePointer?, ctx: OpaquePointer?, vocab: OpaquePointer?
  private var seen: [llama_token] = [], base: (tokens: [llama_token], state: [UInt8])?
  private var stopNow = false
  static let window: UInt32 = 6144
  var ready: Bool { ctx != nil }

  func stop() { stopNow = true }

  func load(_ path: String) async throws {
    try await run {
      if self.ctx != nil { return }
      llama_backend_init()
      var m = llama_model_default_params()
      #if targetEnvironment(simulator)
      m.n_gpu_layers = 0
      #endif
      guard let model = llama_model_load_from_file(path, m) else { throw Trouble.load }
      var c = llama_context_default_params(); let cores = Int32(max(2, min(4, ProcessInfo.processInfo.activeProcessorCount - 2)))
      c.n_ctx = Self.window; c.n_batch = 512; c.n_ubatch = 512; c.n_seq_max = 1; c.n_threads = cores; c.n_threads_batch = cores
      guard let ctx = llama_init_from_model(model, c) else { llama_model_free(model); throw Trouble.load }
      self.model = model; self.ctx = ctx; self.vocab = llama_model_get_vocab(model)
    }
  }
  /// Gives the memory back when the phone needs it. The next question loads it again.
  func unload() { queue.async { if let c = self.ctx { llama_free(c) }; if let m = self.model { llama_model_free(m) }; self.ctx = nil; self.model = nil; self.vocab = nil; self.seen = []; self.base = nil } }

  private func run<T>(_ f: @escaping () throws -> T) async throws -> T { try await withCheckedThrowingContinuation { k in queue.async { do { k.resume(returning: try f()) } catch { k.resume(throwing: error) } } } }

  private func tokens(_ s: String) -> [llama_token] {
    let n = Int32(s.utf8.count); var t = [llama_token](repeating: 0, count: Int(n) + 8)
    let k = llama_tokenize(vocab, s, n, &t, Int32(t.count), false, true); return k > 0 ? Array(t.prefix(Int(k))) : []
  }
  func count(_ s: String) async -> Int { (try? await run { self.vocab == nil ? s.utf8.count / 3 : self.tokens(s).count }) ?? s.utf8.count / 3 }

  private func feed(_ t: ArraySlice<llama_token>) throws {
    var i = t.startIndex
    while i < t.endIndex { if stopNow { throw CancellationError() }
      var part = Array(t[i..<min(i + 512, t.endIndex)]); let n = Int32(part.count)
      if part.withUnsafeMutableBufferPointer({ llama_decode(ctx, llama_batch_get_one($0.baseAddress, n)) }) != 0 { throw Trouble.engine }
      seen += part; i += part.count }
  }

  /// `system` is the fixed beginning. It is remembered, so only the new part has to be read each time.
  func answer(system: String, rest: String, most: Int = 900, piece: @escaping (String) -> Void) async throws -> String {
    stopNow = false
    return try await run {
      guard let ctx = self.ctx, let vocab = self.vocab else { throw Trouble.load }
      let head = self.tokens(system), all = head + self.tokens(rest); if all.count + 64 > Int(Self.window) { throw Trouble.full }
      let mem = llama_get_memory(ctx); let same = zip(self.seen, all).prefix { $0 == $1 }.count
      if same < self.seen.count || same == all.count { // the chat changed: go back to the fixed beginning
        llama_memory_clear(mem, true); self.seen = []
        if let b = self.base, b.tokens == head, b.state.withUnsafeBufferPointer({ llama_state_seq_set_data(ctx, $0.baseAddress, $0.count, 0) }) > 0 { self.seen = head }
        else { do { try self.feed(head[...]) } catch { llama_memory_clear(mem, true); self.seen = []; throw error }
          var s = [UInt8](repeating: 0, count: llama_state_seq_get_size(ctx, 0)); let n = s.withUnsafeMutableBufferPointer { llama_state_seq_get_data(ctx, $0.baseAddress, $0.count, 0) }; self.base = n > 0 ? (head, Array(s.prefix(n))) : nil }
      }
      do { try self.feed(all[self.seen.count...]) } catch { llama_memory_clear(mem, true); self.seen = []; throw error }
      let chain = llama_sampler_chain_init(llama_sampler_chain_default_params()); defer { llama_sampler_free(chain) }
      llama_sampler_chain_add(chain, llama_sampler_init_penalties(llama_vocab_n_tokens(vocab), 128, 1.05, 0, 0.2))
      llama_sampler_chain_add(chain, llama_sampler_init_top_k(20)); llama_sampler_chain_add(chain, llama_sampler_init_top_p(0.8, 1)); llama_sampler_chain_add(chain, llama_sampler_init_temp(0.5)); llama_sampler_chain_add(chain, llama_sampler_init_dist(UInt32.random(in: 1...UInt32.max)))
      var out = "", bytes: [UInt8] = [], buf = [CChar](repeating: 0, count: 256)
      for step in 0..<min(most, Int(Self.window) - all.count - 8) {
        if step % 32 == 31, out.count > 240, out.dropLast(90).range(of: out.suffix(90)) != nil { break } // it says the same again and again
        if self.stopNow { break }
        let t = llama_sampler_sample(chain, ctx, -1); if llama_vocab_is_eog(vocab, t) { break }
        let n = llama_token_to_piece(vocab, t, &buf, Int32(buf.count), 0, true); if n > 0 { bytes += buf.prefix(Int(n)).map { UInt8(bitPattern: $0) } }
        if let s = String(bytes: bytes, encoding: .utf8) { bytes = []; out += s; piece(s); if out.hasSuffix("</tool_call>") { try self.feed([t][...]); break } }
        try self.feed([t][...])
      }
      return out
    }
  }
}
