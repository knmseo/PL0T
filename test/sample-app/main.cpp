#include <chrono>
#include <thread>

#include "pl0t_hot.h"
#include "state.h"
#ifdef _WIN32
#include <windows.h> // the two must get along
#endif

int main() {
  State state;
  hot::Code code("counter_code");
  for (int n = 0; n < 6000; n++) {
    code.update();
    if (auto frame = code.find<void (*)(State *)>("frame")) frame(&state);
    std::this_thread::sleep_for(std::chrono::milliseconds(20));
  }
}
