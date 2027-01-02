#include "pl0t_hot.h"
#include "state.h"

HOT_EXPORT void frame(State *s) {
  s->frames++;
  if (s->frames % 10 == 0) {
    std::printf("one %d\n", s->frames);
    std::fflush(stdout);
  }
}
