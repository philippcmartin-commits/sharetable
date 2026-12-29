using System;
using System.Globalization;
using System.IO;
using System.Text;
using System.Windows.Forms;

/// <summary>The few sentences that are said before there is a page. The rest is in `../src/guide`, with the words in `packages/words`.</summary>
static class Said {
  static readonly string Language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
  static string In(string english, string german, string french) { return Language == "de" ? german : Language == "fr" ? french : english; }

  public static readonly string Preparing = In("Toastable is getting ready", "Toastable wird vorbereitet", "Préparation de Toastable");
  public static readonly string Moment = In("This takes a moment. Your browser then opens a window.", "Das dauert einen Moment. Dann öffnet dein Browser ein Fenster.", "Cela prend un instant. Votre navigateur ouvrira ensuite une fenêtre.");
  public static readonly string OpenAlready = In(
    "The setup of Toastable is open already. Look for its window in the bar at the bottom of the screen.",
    "Das Setup von Toastable ist schon offen. Such sein Fenster in der Leiste unten am Bildschirm.",
    "L’installation de Toastable est déjà ouverte. Cherchez sa fenêtre dans la barre en bas de l’écran.");
  public static readonly string NoRoom = In(
    "There is not enough free space on this disk. Toastable needs 1 GB. Delete something or empty the recycle bin, then open this file again.",
    "Auf diesem Laufwerk ist nicht genug Platz frei. Toastable braucht 1 GB. Lösch etwas oder leere den Papierkorb und öffne diese Datei dann noch einmal.",
    "Il n’y a pas assez d’espace libre sur ce disque. Toastable a besoin de 1 Go. Supprimez quelque chose ou videz la corbeille, puis rouvrez ce fichier.");
  public static readonly string NotStarted = In(
    "Toastable couldn’t start. Open it again. If that doesn’t help, look whether your virus scanner reports something, and show somebody this text:",
    "Toastable konnte nicht starten. Öffne es noch einmal. Wenn das nicht hilft, schau, ob dein Virenscanner etwas meldet, und zeig jemandem diesen Text:",
    "Toastable n’a pas pu démarrer. Ouvrez-le de nouveau. Si cela n’aide pas, regardez si votre antivirus signale quelque chose, et montrez ce texte à quelqu’un :");
  public static readonly string NotWhole = In(
    "Toastable is not whole any more. Open the setup file again and choose “Repair”. Your tables stay as they are.",
    "Toastable ist nicht mehr vollständig. Öffne die Setup-Datei noch einmal und wähle „Reparieren“. Deine Tabellen bleiben, wie sie sind.",
    "Toastable n’est plus complet. Rouvrez le fichier d’installation et choisissez « Réparer ». Vos tables restent telles quelles.");

  /// <summary>quiet: for tests and rehearsals, which show nothing on the screen.</summary>
  public static void Aloud(string text, string details, bool quiet) {
    string whole = details == null ? text : text + Environment.NewLine + Environment.NewLine + details;
    if (quiet) using (var error = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false))) error.WriteLine(whole);
    else MessageBox.Show(whole, "Toastable", MessageBoxButtons.OK, MessageBoxIcon.Warning);
  }
}
