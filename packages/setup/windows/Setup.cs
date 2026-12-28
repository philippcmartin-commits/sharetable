using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.AccessControl;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;

/// <summary>
/// `ShareTable-Setup.exe`: unpacks the program that it carries into a new folder, runs `manage.js guide` there, and takes the folder away again.
///   --rehearse FOLDER [--port NUMBER]     as in `../src/main.ts`: shows nothing and changes nothing outside of that folder
/// </summary>
static class Setup {
  const string Prefix = "ShareTable-Setup-", InUse = "in-use", Program = "program";
  const int FullDisk = unchecked((int)0x80070070), FullHandle = unchecked((int)0x80070027);

  [STAThread]
  static int Main(string[] given) {
    OurNode.LoadOnlyFromWindows();
    string rehearsal;
    var arguments = Arguments(given, out rehearsal);
    if (arguments == null) return 1;
    bool quiet = rehearsal != null;
    bool isFirst;
    // One for each account that is signed in, and one for each folder of a rehearsal.
    using (new Mutex(true, "Local\\ShareTable-Setup" + (quiet ? "-" + Named(rehearsal) : ""), out isFirst)) {
      if (!isFirst) { Said.Aloud(Said.OpenAlready, null, quiet); return 1; }
      if (quiet) return Work(arguments, true, null);
      Application.EnableVisualStyles();
      using (var waiting = new Waiting()) {
        int result = 1;
        var work = new Thread(() => { try { result = Work(arguments, false, waiting.Away); } finally { waiting.End(); } });
        work.SetApartmentState(ApartmentState.STA);
        waiting.Shown += (sender, nothing) => work.Start();
        Application.Run(waiting);
        work.Join();
        return result;
      }
    }
  }

  static List<string> Arguments(string[] given, out string rehearsal) {
    rehearsal = null;
    var arguments = new List<string> { "guide" };
    for (int i = 0; i < given.Length; i += 2) {
      if ((given[i] != "--rehearse" && given[i] != "--port") || i + 1 == given.Length) return null;
      if (given[i] == "--rehearse") rehearsal = Path.GetFullPath(given[i + 1]);
      arguments.Add(given[i]);
      arguments.Add(given[i] == "--rehearse" ? rehearsal : given[i + 1]);
    }
    return arguments;
  }
  static string Named(string folder) {
    using (var sum = SHA256.Create()) return BitConverter.ToString(sum.ComputeHash(Encoding.UTF8.GetBytes(folder.ToUpperInvariant())), 0, 8);
  }

  static int Work(List<string> arguments, bool quiet, Action whenShown) {
    string folder = null;
    FileStream mark = null;
    try {
      ClearOld();
      folder = NewFolder();
      // Beside the program and not in it: installing copies all of that, and nobody can copy this file.
      string program = Path.Combine(folder, Program);
      mark = new FileStream(Path.Combine(folder, InUse), FileMode.CreateNew, FileAccess.Write, FileShare.None);
      using (Stream packed = Assembly.GetExecutingAssembly().GetManifestResourceStream("program.zip"))
      using (var zip = new ZipArchive(packed)) zip.ExtractToDirectory(program);
      string problem = OurNode.Run(program, arguments, null, whenShown, false);
      if (problem == null) return 0;
      Said.Aloud(Said.NotStarted, problem, quiet);
    } catch (Exception error) {
      if (error is IOException && (error.HResult == FullDisk || error.HResult == FullHandle)) Said.Aloud(Said.NoRoom, null, quiet);
      else Said.Aloud(Said.NotStarted, error.Message, quiet);
    } finally {
      if (mark != null) mark.Dispose();
      if (folder != null) Delete(folder, 20);
    }
    return 1;
  }

  /// <summary>A name that nobody can guess, and from its first moment only for this account and Windows itself.</summary>
  static string NewFolder() {
    var random = new byte[16];
    using (var source = RandomNumberGenerator.Create()) source.GetBytes(random);
    string folder = Path.Combine(Path.GetTempPath(), Prefix + BitConverter.ToString(random).Replace("-", "").ToLowerInvariant());
    var rights = new DirectorySecurity();
    rights.SetAccessRuleProtection(true, false);
    foreach (IdentityReference who in new IdentityReference[] { WindowsIdentity.GetCurrent().User, new SecurityIdentifier(WellKnownSidType.LocalSystemSid, null) })
      rights.AddAccessRule(new FileSystemAccessRule(who, FileSystemRights.FullControl, InheritanceFlags.ContainerInherit | InheritanceFlags.ObjectInherit, PropagationFlags.None, AccessControlType.Allow));
    if (Directory.Exists(folder)) throw new IOException(folder);
    Directory.CreateDirectory(folder, rights);
    return folder;
  }

  /// <summary>
  /// What stayed behind when the computer was switched off in between. One that is still needed has a file that can't be deleted: `in-use` as long as this program
  /// holds it, and `node.exe` as long as that runs, also when somebody has ended this program alone.
  /// </summary>
  static void ClearOld() {
    foreach (string old in Directory.GetDirectories(Path.GetTempPath(), Prefix + "*")) {
      if (!Regex.IsMatch(Path.GetFileName(old), "^" + Prefix + @"[0-9a-f]{32}\z") || (File.GetAttributes(old) & FileAttributes.ReparsePoint) != 0) continue;
      try { foreach (string needed in new[] { InUse, Path.Combine(Program, "node.exe") }) File.Delete(Path.Combine(old, needed)); } catch (DirectoryNotFoundException) { } catch (IOException) { continue; } catch (UnauthorizedAccessException) { continue; }
      Delete(old, 1);
    }
  }
  /// <summary>A virus scanner may hold a file for a moment.</summary>
  static void Delete(string folder, int tries) {
    for (int i = 0; i < tries && Directory.Exists(folder); i++) {
      if (i > 0) Thread.Sleep(250);
      try { Directory.Delete(folder, true); } catch (IOException) { } catch (UnauthorizedAccessException) { }
    }
  }
}

/// <summary>What is seen until the browser has opened the real window.</summary>
class Waiting : Form {
  public Waiting() {
    Text = "ShareTable";
    Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
    AutoScaleMode = AutoScaleMode.Font;
    Font = SystemFonts.MessageBoxFont;
    FormBorderStyle = FormBorderStyle.FixedDialog;
    ControlBox = false;
    StartPosition = FormStartPosition.CenterScreen;
    AutoSize = true;
    AutoSizeMode = AutoSizeMode.GrowAndShrink;
    var parts = new TableLayoutPanel { AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, ColumnCount = 1, Padding = new Padding(24), Dock = DockStyle.Fill };
    parts.Controls.Add(new Label { Text = Said.Preparing, AutoSize = true, Font = new Font(Font.FontFamily, Font.Size * 1.4f), Margin = new Padding(0, 0, 0, 12) });
    parts.Controls.Add(new ProgressBar { Style = ProgressBarStyle.Marquee, Dock = DockStyle.Top, AccessibleName = Said.Preparing, Margin = new Padding(0, 0, 0, 12) });
    parts.Controls.Add(new Label { Text = Said.Moment, AutoSize = true, MaximumSize = new Size(420, 0), Margin = new Padding(0) });
    Controls.Add(parts);
  }
  void Later(Action what) { try { BeginInvoke(what); } catch (InvalidOperationException) { } }
  /// <summary>The program stays until the end, to clean up. Nobody has to see that.</summary>
  public void Away() { Later(Hide); }
  public void End() { Later(Close); }
}
