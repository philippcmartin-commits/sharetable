using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;

/// <summary>Starts the Node that lies in a folder of ShareTable, with `manage.js` beside it. C# 5, because that is what the compiler of Windows knows.</summary>
static class OurNode {
  /// <summary>`openWindow` in `../src/app/open.ts` says it.</summary>
  const string Shown = "The window is open";
  const int KeptLines = 12;

  [DllImport("kernel32.dll", SetLastError = true)]
  static extern bool SetDefaultDllDirectories(uint folders);
  const uint OnlySystem32 = 0x800;

  /// <summary>First of all: nothing that lies beside this file is ever loaded. In a folder for downloads anything can lie there.</summary>
  public static void LoadOnlyFromWindows() { SetDefaultDllDirectories(OnlySystem32); }

  /// <summary>`told`: said to it through its input, because every program can read the arguments of another one. Runs until the end, or, if the window alone matters, until it is open. Returns null if all went well, or else what it said last.</summary>
  public static string Run(string folder, IEnumerable<string> arguments, string told, Action whenShown, bool untilShown) {
    var line = new StringBuilder(Quoted(Path.Combine(folder, "manage.js")));
    foreach (string argument in arguments) line.Append(' ').Append(Quoted(argument));
    var info = new ProcessStartInfo(Path.Combine(folder, "node.exe"), line.ToString()) {
      UseShellExecute = false, CreateNoWindow = true, WorkingDirectory = folder,
      RedirectStandardInput = told != null, RedirectStandardOutput = true, RedirectStandardError = true, StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
    };
    // What somebody set for their own work with Node could load other code or switch off a check here.
    var names = new List<string>();
    foreach (string name in info.EnvironmentVariables.Keys) if (name.StartsWith("node_", StringComparison.OrdinalIgnoreCase) || name.StartsWith("openssl_", StringComparison.OrdinalIgnoreCase)) names.Add(name);
    foreach (string name in names) info.EnvironmentVariables.Remove(name);

    var last = new Queue<string>();
    using (var shown = new ManualResetEvent(false))
    using (var node = new Process { StartInfo = info, EnableRaisingEvents = true }) {
      node.OutputDataReceived += (sender, said) => { if (said.Data == Shown) { if (whenShown != null) whenShown(); try { shown.Set(); } catch (ObjectDisposedException) { } } };
      node.ErrorDataReceived += (sender, said) => { if (!string.IsNullOrWhiteSpace(said.Data)) lock (last) { last.Enqueue(said.Data); if (last.Count > KeptLines) last.Dequeue(); } };
      node.Start();
      // If it has ended already, it says why itself.
      if (told != null) try { using (Stream input = node.StandardInput.BaseStream) { byte[] bytes = Encoding.UTF8.GetBytes(told); input.Write(bytes, 0, bytes.Length); } } catch (IOException) { }
      node.BeginOutputReadLine();
      node.BeginErrorReadLine();
      while (!node.WaitForExit(200)) if (untilShown && shown.WaitOne(0)) return null;
      node.WaitForExit();
      if (node.ExitCode == 0) return null;
      lock (last) return last.Count > 0 ? string.Join(Environment.NewLine, last) : "Exit code " + node.ExitCode.ToString(CultureInfo.InvariantCulture);
    }
  }

  /// <summary>As Windows takes a line apart again: a "\" counts only in front of a quotation mark.</summary>
  static string Quoted(string argument) {
    var text = new StringBuilder("\"");
    int slashes = 0;
    foreach (char sign in argument) {
      if (sign == '\\') { slashes++; continue; }
      text.Append('\\', sign == '"' ? slashes * 2 + 1 : slashes).Append(sign);
      slashes = 0;
    }
    return text.Append('\\', slashes * 2).Append('"').ToString();
  }
}
