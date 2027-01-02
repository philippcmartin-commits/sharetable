using System;
using System.ComponentModel;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;

/// <summary>
/// `Toastable.exe`: opens the app without a black window. And the two things that Node can't do by itself: asking for an administrator, and making a link for the menu.
///   (nothing) | toastable:...                       opens the app
///   remove                                           opens the app where it asks whether to remove Toastable. For Windows' list of programs
///   firewall-open | firewall-close PORT [--show]     a rule for one port. --show only says what would run
///   link FILE.lnk                                    a link to this program
///   desktop                                          says where the desktop of this account is
///   icon                                             gives our window its sharp icon, until its input ends
/// </summary>
static class Launcher {
  const int Refused = 2;
  const int NoAdministrator = 1223;

  [STAThread]
  static int Main(string[] given) {
    OurNode.LoadOnlyFromWindows();
    string first = given.Length > 0 ? given[0] : "";
    try {
      if (first == "firewall-open" || first == "firewall-close") return Firewall(first == "firewall-open", given);
      if (first == "link" && given.Length == 2) { MenuLink.Make(given[1], Application); return 0; }
      if (first == "desktop" && given.Length == 1) { SayDesktop(); return 0; }
      if (first == "icon" && given.Length == 1) return WindowIcon.Keep();
      if (given.Length > 1 || (first != "" && first != "remove" && !first.StartsWith("toastable:", StringComparison.OrdinalIgnoreCase))) return 1;
      return Open(first);
    } catch (Exception error) {
      if (first == "" || first == "remove" || first.StartsWith("toastable:", StringComparison.OrdinalIgnoreCase)) Said.Aloud(Said.NotStarted, error.Message, IsQuiet);
      else Console.Error.WriteLine(error.Message);
      return 1;
    }
  }
  static string Application { get { return System.Reflection.Assembly.GetExecutingAssembly().Location; } }
  /// <summary>Tests set this, so that no message waits on a screen where nobody is.</summary>
  static bool IsQuiet { get { return Environment.GetEnvironmentVariable("TOASTABLE_NO_PAUSE") == "1"; } }

  static int Open(string told) {
    string here = Path.GetDirectoryName(Application);
    string current = Path.Combine(here, "current");
    string version = File.Exists(current) ? File.ReadAllText(current).Trim() : "";
    string folder = Path.Combine(here, "versions", version);
    if (!Regex.IsMatch(version, @"^[0-9A-Za-z][0-9A-Za-z.+-]*$") || !File.Exists(Path.Combine(folder, "node.exe"))) { Said.Aloud(Said.NotWhole, null, IsQuiet); return 1; }
    // A link may have an invite in it. What it says is only looked at in the app, as if somebody had pasted it.
    string problem = told == "" ? OurNode.Run(folder, new[] { "open" }, null, null, true) : OurNode.Run(folder, new[] { "open", "--link" }, told, null, true);
    if (problem == null) return 0;
    Said.Aloud(Said.NotStarted, problem, IsQuiet);
    return 1;
  }

  /// <summary>Somebody may have moved it, for example into OneDrive. As bytes, because the letters of the console can't say every name.</summary>
  static void SayDesktop() {
    byte[] path = new UTF8Encoding(false).GetBytes(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory));
    using (Stream to = Console.OpenStandardOutput()) to.Write(path, 0, path.Length);
  }

  /// <summary>
  /// Only `netsh.exe` of Windows runs as administrator, with words that stand here and a number that was checked. This program itself lies in a folder of the
  /// person, where others of their programs can write, so it must never have these rights.
  /// </summary>
  static int Firewall(bool open, string[] given) {
    bool show = given.Length == 3 && given[2] == "--show";
    int port;
    if ((given.Length != 2 && !show) || !Regex.IsMatch(given[1], @"^[1-9][0-9]{3,4}\z") || !int.TryParse(given[1], NumberStyles.None, CultureInfo.InvariantCulture, out port) || port < 1024 || port > 65535) return 1;
    string number = port.ToString(CultureInfo.InvariantCulture);
    string rule = open
      ? "advfirewall firewall add rule name=Toastable-" + number + " dir=in action=allow protocol=TCP localport=" + number + " profile=private"
      : "advfirewall firewall delete rule name=Toastable-" + number;
    var info = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "netsh.exe"), rule) { Verb = "runas", UseShellExecute = true, WindowStyle = ProcessWindowStyle.Hidden, WorkingDirectory = Environment.SystemDirectory };
    if (show) { Console.Out.WriteLine(info.Verb + " " + info.FileName + " " + info.Arguments); return 0; }
    try {
      using (Process netsh = Process.Start(info)) { netsh.WaitForExit(); return netsh.ExitCode == 0 ? 0 : 1; }
    } catch (Win32Exception error) {
      if (error.NativeErrorCode == NoAdministrator) return Refused;
      throw;
    }
  }
}

/// <summary>The scripts of Windows that make such links can't write every name of a person, so this takes the way of Windows itself.</summary>
static class MenuLink {
  [ComImport, Guid("00021401-0000-0000-C000-000000000046")]
  class ShellLink { }
  /// <summary>The order is that of Windows. What isn't used stands only as a place.</summary>
  [ComImport, Guid("000214F9-0000-0000-C000-000000000046"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IShellLinkW {
    void GetPath(); void GetIDList(); void SetIDList(); void GetDescription();
    void SetDescription([MarshalAs(UnmanagedType.LPWStr)] string text);
    void GetWorkingDirectory();
    void SetWorkingDirectory([MarshalAs(UnmanagedType.LPWStr)] string folder);
    void GetArguments(); void SetArguments(); void GetHotkey(); void SetHotkey(); void GetShowCmd(); void SetShowCmd(); void GetIconLocation(); void SetIconLocation(); void SetRelativePath(); void Resolve();
    void SetPath([MarshalAs(UnmanagedType.LPWStr)] string file);
  }

  public static void Make(string file, string program) {
    var link = (IShellLinkW)new ShellLink();
    link.SetPath(program);
    link.SetWorkingDirectory(Path.GetDirectoryName(program));
    link.SetDescription("Toastable");
    Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file)));
    ((System.Runtime.InteropServices.ComTypes.IPersistFile)link).Save(Path.GetFullPath(file), true);
  }
}
