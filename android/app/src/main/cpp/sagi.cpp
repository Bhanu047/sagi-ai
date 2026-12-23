// Qwen, running inside the phone. Everything here is called from one thread, except stop() and count().
#include <jni.h>
#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdio>
#include <string>
#include <vector>
#include "ggml-backend.h"
#include "llama.h"

static llama_model *model; static llama_context *ctx; static const llama_vocab *vocab;
static std::vector<llama_token> seen, baseTokens; static std::vector<uint8_t> baseState;
static std::atomic<bool> stopNow{false}; static double first = 0, speed = 0; static std::string folder;
static constexpr int WINDOW = 6144;
using Clock = std::chrono::steady_clock;

static std::string text(JNIEnv *e, jbyteArray a) { std::string s(e->GetArrayLength(a), 0); e->GetByteArrayRegion(a, 0, (jsize) s.size(), (jbyte *) s.data()); return s; }
static jbyteArray bytes(JNIEnv *e, const std::string &s) { jbyteArray a = e->NewByteArray((jsize) s.size()); e->SetByteArrayRegion(a, 0, (jsize) s.size(), (const jbyte *) s.data()); return a; }
static std::vector<llama_token> tokens(const std::string &s) { std::vector<llama_token> t(s.size() + 8); int n = llama_tokenize(vocab, s.data(), (int) s.size(), t.data(), (int) t.size(), false, true); t.resize(std::max(n, 0)); return t; }

static const char *feed(const std::vector<llama_token> &t, size_t from) {
  for (size_t i = from; i < t.size();) {
    if (stopNow) return "stopped";
    std::vector<llama_token> part(t.begin() + i, t.begin() + std::min(i + 256, t.size()));
    if (llama_decode(ctx, llama_batch_get_one(part.data(), (int) part.size())) != 0) return "engine";
    seen.insert(seen.end(), part.begin(), part.end()); i += part.size();
  }
  return nullptr;
}
static void forget() { llama_memory_clear(llama_get_memory(ctx), true); seen.clear(); }
static bool put(const std::vector<uint8_t> &s) { return !s.empty() && llama_state_seq_set_data(ctx, s.data(), s.size(), 0) > 0; }
static std::string place(const std::vector<llama_token> &h) { uint64_t x = 14695981039346656037ull; for (llama_token t : h) x = (x ^ (uint32_t) t) * 1099511628211ull; return folder + "/start-" + std::to_string(h.size()) + "-" + std::to_string(x); }

// Puts the AI right after the fixed beginning: from memory, from a file, or by reading it.
static const char *settle(const std::vector<llama_token> &head) {
  forget();
  if (head == baseTokens && put(baseState)) { seen = head; return nullptr; }
  std::string p = place(head);
  if (FILE *f = fopen(p.c_str(), "rb")) { fseek(f, 0, SEEK_END); std::vector<uint8_t> s((size_t) std::max(0L, ftell(f))); rewind(f); bool ok = fread(s.data(), 1, s.size(), f) == s.size(); fclose(f); if (ok && put(s)) { seen = baseTokens = head; baseState = std::move(s); return nullptr; } forget(); }
  if (const char *bad = feed(head, 0)) { forget(); return bad; }
  std::vector<uint8_t> s(llama_state_seq_get_size(ctx, 0)); s.resize(llama_state_seq_get_data(ctx, s.data(), s.size(), 0));
  baseTokens = s.empty() ? std::vector<llama_token>() : head; baseState = s;
  std::string part = p + ".part"; if (FILE *f = fopen(part.c_str(), "wb")) { bool ok = fwrite(s.data(), 1, s.size(), f) == s.size(); ok = fclose(f) == 0 && ok; if (ok) rename(part.c_str(), p.c_str()); else remove(part.c_str()); }
  return nullptr;
}
// How many of these bytes are complete letters.
static size_t whole(const std::string &s) { size_t n = s.size(), i = n; while (i > 0 && n - i < 4) { unsigned char c = s[--i]; if ((c & 0xC0) == 0x80) continue; size_t need = c < 0x80 ? 1 : c >= 0xF0 ? 4 : c >= 0xE0 ? 3 : 2; return n - i >= need ? n : i; } return n; }

#define J(name) Java_com_bhanuvejendla_sagi_Brain_##name
extern "C" {
JNIEXPORT void JNICALL J(init)(JNIEnv *e, jclass, jbyteArray libs, jbyteArray keep) { ggml_backend_load_all_from_path(text(e, libs).c_str()); llama_backend_init(); folder = text(e, keep); }
JNIEXPORT jboolean JNICALL J(load)(JNIEnv *e, jclass, jbyteArray path, jint threads) {
  if (ctx) return true;
  auto m = llama_model_default_params(); m.n_gpu_layers = 0; model = llama_model_load_from_file(text(e, path).c_str(), m); if (!model) return false;
  auto c = llama_context_default_params(); c.n_ctx = WINDOW; c.n_batch = 256; c.n_ubatch = 256; c.n_seq_max = 1; c.n_threads = threads; c.n_threads_batch = threads;
  ctx = llama_init_from_model(model, c); if (!ctx) { llama_model_free(model); model = nullptr; return false; }
  vocab = llama_model_get_vocab(model); return true;
}
JNIEXPORT void JNICALL J(stop)(JNIEnv *, jclass) { stopNow = true; }
JNIEXPORT void JNICALL J(ready)(JNIEnv *, jclass) { stopNow = false; }
JNIEXPORT jint JNICALL J(count)(JNIEnv *e, jclass, jbyteArray s) { if (!vocab) return e->GetArrayLength(s) / 3; return (jint) tokens(text(e, s)).size(); }
JNIEXPORT void JNICALL J(warm)(JNIEnv *e, jclass, jbyteArray head) { if (!ctx || !seen.empty()) return; settle(tokens(text(e, head))); }
JNIEXPORT jdoubleArray JNICALL J(pace)(JNIEnv *e, jclass) { double v[2] = {first, speed}; jdoubleArray a = e->NewDoubleArray(2); e->SetDoubleArrayRegion(a, 0, 2, v); return a; }
// Gives every piece to piece(byte[]) and the whole answer back. Throws with one word when it cannot answer.
JNIEXPORT jbyteArray JNICALL J(think)(JNIEnv *e, jclass k, jbyteArray h, jbyteArray r, jobject to) {
  auto no = [&](const char *w) -> jbyteArray { e->ThrowNew(e->FindClass("java/lang/IllegalStateException"), w); return nullptr; };
  if (!ctx) return no("load"); auto began = Clock::now();
  auto head = tokens(text(e, h)), all = head, rest = tokens(text(e, r)); all.insert(all.end(), rest.begin(), rest.end()); if ((int) all.size() + 64 > WINDOW) return no("full");
  size_t same = 0; while (same < seen.size() && same < all.size() && seen[same] == all[same]) same++;
  const char *bad = nullptr; if (same < seen.size() || same == all.size()) bad = settle(head); if (!bad) bad = feed(all, seen.size()); if (bad) { forget(); return no(bad); }
  jmethodID piece = e->GetMethodID(e->GetObjectClass(to), "piece", "([B)V");
  auto *chain = llama_sampler_chain_init(llama_sampler_chain_default_params());
  llama_sampler_chain_add(chain, llama_sampler_init_top_k(40)); llama_sampler_chain_add(chain, llama_sampler_init_top_p(0.8f, 1)); llama_sampler_chain_add(chain, llama_sampler_init_temp(0.5f)); llama_sampler_chain_add(chain, llama_sampler_init_dist((uint32_t) Clock::now().time_since_epoch().count()));
  std::string out, wait; int made = 0; Clock::time_point spoke; int most = std::min(900, WINDOW - (int) all.size() - 8);
  for (int i = 0; i < most && !stopNow; i++) {
    if (i % 32 == 31 && out.size() > 300 && out.rfind(out.substr(out.size() - 120), out.size() - 121) != std::string::npos) break; // it says the same again and again
    llama_token t = llama_sampler_sample(chain, ctx, -1); if (llama_vocab_is_eog(vocab, t)) break; if (!made++) spoke = Clock::now();
    char b[256]; int n = llama_token_to_piece(vocab, t, b, sizeof b, 0, true); if (n > 0) wait.append(b, n);
    if (size_t w = whole(wait)) { std::string p = wait.substr(0, w); wait.erase(0, w); out += p; jbyteArray a = bytes(e, p); e->CallVoidMethod(to, piece, a); e->DeleteLocalRef(a); if (e->ExceptionCheck()) { llama_sampler_free(chain); return nullptr; } }
    bool end = out.size() >= 12 && out.compare(out.size() - 12, 12, "</tool_call>") == 0; if ((bad = feed({t}, 0)) || end) break;
  }
  llama_sampler_free(chain); if (bad && std::string(bad) == "engine") { forget(); return no(bad); }
  if (made > 1) { first = std::chrono::duration<double>(spoke - began).count(); speed = made * 0.75 / std::max(0.01, std::chrono::duration<double>(Clock::now() - spoke).count()); }
  return bytes(e, out);
}
}
