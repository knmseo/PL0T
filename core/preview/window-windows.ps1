# Takes a picture of the biggest window of a program, or of one it started. Prints ok, flat (one colour), small (minimised) or none.
param([int]$Id, [string]$File, [int]$Wide)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;
public static class Look {
  public struct Box { public int Left, Top, Right, Bottom; }
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint id);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsIconic(IntPtr window);
  [DllImport("user32.dll")] static extern bool GetClientRect(IntPtr window, out Box box);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassNameW(IntPtr window, StringBuilder name, int most);
  [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr window, IntPtr to, uint how);
  [DllImport("user32.dll")] static extern bool SetProcessDPIAware();

  public static string Take(int[] ids, string file, int wide) {
    SetProcessDPIAware();
    var mine = new HashSet<int>(ids);
    IntPtr best = IntPtr.Zero;
    int w = 0, h = 0;
    bool small = false;
    EnumWindows((window, more) => {
      uint id;
      GetWindowThreadProcessId(window, out id);
      if (!mine.Contains((int)id) || !IsWindowVisible(window)) return true;
      var name = new StringBuilder(200);
      GetClassNameW(window, name, 200);
      if (name.ToString() == "ConsoleWindowClass" || name.ToString() == "PseudoConsoleWindow") return true;
      if (IsIconic(window)) { small = true; return true; }
      Box b;
      GetClientRect(window, out b);
      if ((long)b.Right * b.Bottom > (long)w * h) { best = window; w = b.Right; h = b.Bottom; }
      return true;
    }, IntPtr.Zero);
    if (w < 2 || h < 2) return small ? "small" : "none";
    using (var all = new Bitmap(w, h, PixelFormat.Format32bppRgb)) {
      using (var g = Graphics.FromImage(all)) {
        IntPtr to = g.GetHdc();
        PrintWindow(best, to, 3); // only the inside, and what the graphics card drew too
        g.ReleaseHdc(to);
      }
      bool flat = true;
      int first = all.GetPixel(0, 0).ToArgb();
      for (int y = 0; flat && y < 60; y++)
        for (int x = 0; flat && x < 60; x++)
          flat = all.GetPixel(x * (w - 1) / 59, y * (h - 1) / 59).ToArgb() == first;
      double k = Math.Min(1.0, (double)wide / Math.Max(w, h));
      using (var fit = new Bitmap(Math.Max(1, (int)(w * k)), Math.Max(1, (int)(h * k)), PixelFormat.Format24bppRgb)) {
        using (var g = Graphics.FromImage(fit)) {
          g.InterpolationMode = InterpolationMode.HighQualityBicubic;
          g.DrawImage(all, 0, 0, fit.Width, fit.Height);
        }
        fit.Save(file, ImageFormat.Png);
      }
      return flat ? "flat" : "ok";
    }
  }
}
'@
$all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId
$mine = New-Object System.Collections.Generic.List[int]
$mine.Add($Id)
for ($i = 0; $i -lt $mine.Count; $i++) {
  foreach ($p in $all) {
    if ($p.ParentProcessId -eq $mine[$i] -and -not $mine.Contains([int]$p.ProcessId)) { $mine.Add([int]$p.ProcessId) }
  }
}
[Look]::Take($mine.ToArray(), $File, $Wide)
