// A window that the graphics card draws: red on the left, blue on the right
#include <windows.h>
#include <GL/gl.h>
#include <cstdio>

int main() {
  WNDCLASSA kind = {};
  kind.style = CS_OWNDC;
  kind.lpfnWndProc = DefWindowProcA;
  kind.hInstance = GetModuleHandleA(nullptr);
  kind.lpszClassName = "colours";
  RegisterClassA(&kind);
  HWND window = CreateWindowA("colours", "colours", WS_OVERLAPPEDWINDOW | WS_VISIBLE, 40, 40, 640, 400, nullptr, nullptr,
                              kind.hInstance, nullptr);
  HDC dc = GetDC(window);
  PIXELFORMATDESCRIPTOR want = {sizeof(want), 1};
  want.dwFlags = PFD_DRAW_TO_WINDOW | PFD_SUPPORT_OPENGL | PFD_DOUBLEBUFFER;
  want.cColorBits = 32;
  SetPixelFormat(dc, ChoosePixelFormat(dc, &want), &want);
  wglMakeCurrent(dc, wglCreateContext(dc));
  std::printf("drawn by %s\n", reinterpret_cast<const char *>(glGetString(GL_RENDERER)));
  std::fflush(stdout);
  for (;;) {
    MSG m;
    while (PeekMessageA(&m, nullptr, 0, 0, PM_REMOVE)) DispatchMessageA(&m);
    RECT r;
    GetClientRect(window, &r);
    glEnable(GL_SCISSOR_TEST);
    glScissor(0, 0, r.right / 2, r.bottom);
    glClearColor(1, 0, 0, 1);
    glClear(GL_COLOR_BUFFER_BIT);
    glScissor(r.right / 2, 0, r.right, r.bottom);
    glClearColor(0, 0, 1, 1);
    glClear(GL_COLOR_BUFFER_BIT);
    SwapBuffers(dc);
    Sleep(16);
  }
}
