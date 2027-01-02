// pl0t_hot.h: swaps the code of a running C++ program, without closing it.
// From PL0T (MIT licence). One file, C++17, Windows, Mac and Linux. Nothing else is needed.
//
// The program is split in two. The small part that starts (main.cpp) opens the window and owns everything that must stay:
// the window, the pictures, the state of the game. The code you work on is a shared library. After a build, main.cpp loads
// the new library and calls into that.
//
//   hot::Code code("game_code");                 // the library, next to the program
//   while (running) {
//     code.update();                             // once per frame, while nothing from the library is running
//     if (auto frame = code.find<void (*)(Game *)>("game_frame")) frame(&game);
//   }
//
// In the library: HOT_EXPORT void game_frame(Game *game) { ... }
//
// What to know:
// - Variables of the library (global or static) start over after a swap. Keep what must stay in the state main.cpp owns.
// - Ask find() again every frame. Don't keep a function, or an object with virtual functions, from before a swap.
// - Libraries with a state of their own (raylib, SDL, OpenGL loaders) must be shared, not static, when both parts use them.
#pragma once
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <string>
#include <system_error>

#ifdef _WIN32
#define HOT_EXPORT extern "C" __declspec(dllexport)
// windows.h has a Rectangle, CloseWindow and ShowCursor, and so has raylib. Only these four are needed, so it is left out here.
extern "C" {
__declspec(dllimport) struct HINSTANCE__ *__stdcall LoadLibraryW(const wchar_t *);
__declspec(dllimport) unsigned long __stdcall GetLastError(void);
__declspec(dllimport) unsigned long __stdcall GetModuleFileNameW(struct HINSTANCE__ *, wchar_t *, unsigned long);
#ifdef _WIN64
__declspec(dllimport) long long(__stdcall *__stdcall GetProcAddress(struct HINSTANCE__ *, const char *))();
#else
__declspec(dllimport) int(__stdcall *__stdcall GetProcAddress(struct HINSTANCE__ *, const char *))();
#endif
}
#else
#define HOT_EXPORT extern "C" __attribute__((visibility("default")))
#include <dlfcn.h>
#ifdef __APPLE__
#include <mach-o/dyld.h>
#endif
#endif

namespace hot {
namespace fs = std::filesystem;

// PL0T reads these lines. They go to stderr, which isn't held back.
inline void say(const char *what, const std::string &more = "") {
  std::fprintf(stderr, "[hot] %s%s%s\n", what, more.empty() ? "" : ": ", more.c_str());
  std::fflush(stderr);
}

inline fs::path program_folder() {
#ifdef _WIN32
  wchar_t name[4096];
  unsigned long n = GetModuleFileNameW(nullptr, name, 4096);
  return fs::path(std::wstring(name, n)).parent_path();
#elif defined(__APPLE__)
  char name[4096];
  uint32_t n = sizeof name;
  if (_NSGetExecutablePath(name, &n) != 0) return fs::current_path();
  std::error_code e;
  fs::path real = fs::canonical(name, e);
  return (e ? fs::path(name) : real).parent_path();
#else
  std::error_code e;
  fs::path real = fs::read_symlink("/proc/self/exe", e);
  return e ? fs::current_path() : real.parent_path();
#endif
}

class Code {
 public:
  explicit Code(const std::string &name) : name_(name) {
    const fs::path folder = program_folder();
#ifdef _WIN32
    file_ = folder / (name + ".dll");
    std::error_code e;
    if (!fs::exists(file_, e) && fs::exists(folder / ("lib" + name + ".dll"), e)) file_ = folder / ("lib" + name + ".dll");
#elif defined(__APPLE__)
    file_ = folder / ("lib" + name + ".dylib");
#else
    file_ = folder / ("lib" + name + ".so");
#endif
    // PL0T changes this file when a build is complete. Without PL0T the library itself is watched.
    if (const char *signal = std::getenv("PL0T_HOT")) signal_ = signal;
    clean();
    seen_ = changed_at();
    if (load()) say("ready");
  }
  ~Code() { clean(); }
  Code(const Code &) = delete;
  Code &operator=(const Code &) = delete;

  // Loads the new code when there is some. True right after a swap. When it can't be loaded the old code goes on.
  bool update() {
    const fs::file_time_type now = changed_at();
    if (now == seen_) return false;
    if (signal_.empty() && now != waiting_) {  // still being written, maybe: look again in the next frame
      waiting_ = now;
      return false;
    }
    seen_ = now;
    if (!load()) return false;
    say("swapped");
    return true;
  }

  // A function of the library, or null when it has none of that name
  template <class F>
  F find(const char *function) const {
    if (!library_) return nullptr;
#ifdef _WIN32
    return reinterpret_cast<F>(reinterpret_cast<void *>(GetProcAddress(library_, function)));
#else
    return reinterpret_cast<F>(dlsym(library_, function));
#endif
  }

  explicit operator bool() const { return library_ != nullptr; }
  int swaps() const { return count_ > 0 ? count_ - 1 : 0; }

 private:
  fs::file_time_type changed_at() const {
    std::error_code e;
    const fs::file_time_type t = fs::last_write_time(signal_.empty() ? file_ : signal_, e);
    return e ? seen_ : t;
  }

  // A copy is loaded, so the next build can write the real one. Old copies stay loaded: something may still point into them.
  bool load() {
    std::error_code e;
    const fs::path copy =
        file_.parent_path() / (name_ + ".hot" + std::to_string(count_) + file_.extension().string());
    fs::remove(copy, e);
    fs::copy_file(file_, copy, fs::copy_options::overwrite_existing, e);
    if (e) {
      say("failed", file_.filename().string() + " can't be copied, " + e.message());
      return false;
    }
#ifdef _WIN32
    auto fresh = LoadLibraryW(copy.wstring().c_str());
    if (!fresh) say("failed", "Windows error " + std::to_string(GetLastError()));
#else
    void *fresh = dlopen(copy.string().c_str(), RTLD_NOW | RTLD_LOCAL);
    if (!fresh) say("failed", dlerror());
#endif
    if (!fresh) return false;
    library_ = fresh;
    count_++;
    return true;
  }

  void clean() const {
    std::error_code e;
    for (fs::directory_iterator at(file_.parent_path(), e), end; !e && at != end; at.increment(e)) {
      std::error_code ignored;  // one that is in use stays until the next start
      if (at->path().filename().string().rfind(name_ + ".hot", 0) == 0) fs::remove(at->path(), ignored);
    }
  }

  std::string name_;
  fs::path file_;
  fs::path signal_;
  fs::file_time_type seen_{};
  fs::file_time_type waiting_{};
  int count_ = 0;
#ifdef _WIN32
  struct HINSTANCE__ *library_ = nullptr;
#else
  void *library_ = nullptr;
#endif
};
}  // namespace hot
