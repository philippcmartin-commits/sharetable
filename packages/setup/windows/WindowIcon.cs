using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

/// <summary>
/// The sharp icon for the window of the setup and the app. A browser draws the icon of a page with 16 pixels, whatever the page offers, and the bar at the bottom of
/// the screen needs up to 48. So this gives the window the one of this program, and again after each page, because the browser then puts its own back.
/// </summary>
static class WindowIcon {
  /// <summary>`../src/window/windowIcon.ts` waits for it, so that only windows that come afterwards are touched.</summary>
  const string Ready = "ready";
  const int LookMs = 80, SearchEach = 4, Small = 0, Big = 1;
  /// <summary>Where the compiler puts the icon of a program.</summary>
  static readonly IntPtr OwnIcon = (IntPtr)32512;

  delegate bool Each(IntPtr window, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr nothing);
  [DllImport("user32.dll")] static extern bool IsWindow(IntPtr window);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll")] static extern uint GetDpiForWindow(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int longest);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int longest);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr LoadImage(IntPtr program, IntPtr name, uint kind, int width, int height, uint how);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr GetModuleHandle(string name);
  [DllImport("user32.dll")] static extern IntPtr SendMessageTimeout(IntPtr window, uint message, IntPtr which, IntPtr what, uint how, uint longestMs, out IntPtr answer);
  const uint GetIcon = 0x7F, SetIcon = 0x80, KindIcon = 1, NotIfItHangs = 2;

  static readonly Dictionary<int, IntPtr> drawn = new Dictionary<int, IntPtr>();
  /// <summary>What the browser had given to each of its windows, for small and big.</summary>
  static readonly Dictionary<IntPtr, IntPtr[]> ours = new Dictionary<IntPtr, IntPtr[]>();

  /// <summary>Until whoever started this has ended.</summary>
  public static int Keep() {
    var isOver = new ManualResetEvent(false);
    new Thread(() => { try { while (Console.In.Read() >= 0) { } } finally { isOver.Set(); } }) { IsBackground = true }.Start();
    var before = new HashSet<IntPtr>(Browsers());
    Console.Out.WriteLine(Ready);
    Console.Out.Flush();
    for (int turn = 0; !isOver.WaitOne(LookMs); turn++) {
      if (turn % SearchEach == 0) foreach (IntPtr window in Browsers()) if (!before.Contains(window) && !ours.ContainsKey(window) && IsToastable(window)) ours.Add(window, new IntPtr[2]);
      foreach (IntPtr window in new List<IntPtr>(ours.Keys)) {
        if (!IsWindow(window)) { ours.Remove(window); continue; }
        Give(window, Small, 16);
        Give(window, Big, 24);
      }
    }
    // Ours go with this program, and the last page may stay open.
    foreach (var one in ours) foreach (int which in new[] { Small, Big }) if (one.Value[which] != IntPtr.Zero) Send(one.Key, SetIcon, which, one.Value[which]);
    return 0;
  }

  static void Give(IntPtr window, int which, int size) {
    IntPtr wanted = Drawn(size * (int)GetDpiForWindow(window) / 96), now = Send(window, GetIcon, which, IntPtr.Zero);
    if (wanted == IntPtr.Zero || now == wanted) return;
    if (!drawn.ContainsValue(now)) ours[window][which] = now;
    Send(window, SetIcon, which, wanted);
  }
  static IntPtr Drawn(int pixels) {
    IntPtr icon;
    if (!drawn.TryGetValue(pixels, out icon)) drawn[pixels] = icon = LoadImage(GetModuleHandle(null), OwnIcon, KindIcon, pixels, pixels, 0);
    return icon;
  }
  static IntPtr Send(IntPtr window, uint message, int which, IntPtr what) {
    IntPtr answer;
    SendMessageTimeout(window, message, (IntPtr)which, what, NotIfItHangs, 500, out answer);
    return answer;
  }
  /// <summary>The windows of Edge and Chrome, which have this name for both.</summary>
  static List<IntPtr> Browsers() {
    var all = new List<IntPtr>();
    EnumWindows((window, nothing) => {
      var kind = new StringBuilder(64);
      GetClassName(window, kind, kind.Capacity);
      if (kind.ToString() == "Chrome_WidgetWin_1" && IsWindowVisible(window)) all.Add(window);
      return true;
    }, IntPtr.Zero);
    return all;
  }
  /// <summary>`../src/guide/frame.ts` makes the titles. An ordinary window has the name of the browser behind it.</summary>
  static bool IsToastable(IntPtr window) {
    var title = new StringBuilder(512);
    GetWindowText(window, title, title.Capacity);
    return title.ToString() == "Toastable" || title.ToString().EndsWith(" · Toastable", StringComparison.Ordinal);
  }
}
