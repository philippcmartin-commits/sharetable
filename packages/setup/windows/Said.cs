using System;
using System.Globalization;
using System.IO;
using System.Text;
using System.Windows.Forms;

/// <summary>The few sentences that are said before there is a page. The rest is in `../src/guide`, with the words in `packages/words`.</summary>
static class Said {
  static readonly string Language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
  static string In(string english, string german, string french) { return Language == "de" ? german : Language == "fr" ? french : english; }

  public static readonly string Preparing = In("ShareTable is getting ready", "ShareTable wird vorbereitet", "Préparation de ShareTable");
  public static readonly string Moment = In("This takes a moment. Your browser then opens a window.", "Das dauert einen Moment. Dann öffnet dein Browser ein Fenster.", "Cela prend un instant. Votre navigateur ouvrira ensuite une fenêtre.");
  public static readonly string OpenAlready = In(
    "The setup of ShareTable is open already. Look for its window in the bar at the bottom of the screen.",
    "Das Setup von ShareTable ist schon offen. Such sein Fenster in der Leiste unten am Bildschirm.",
    "L’installation de ShareTable est déjà ouverte. Cherchez sa fenêtre dans la barre en bas de l’écran.");
  public static readonly string NoRoom = In(
    "There is not enough free space on this disk. ShareTable needs 1 GB. Delete something or empty the recycle bin, then open this file again.",
    "Auf diesem Laufwerk ist nicht genug Platz frei. ShareTable braucht 1 GB. Lösch etwas oder leere den Papierkorb und öffne diese Datei dann noch einmal.",
    "Il n’y a pas assez d’espace libre sur ce disque. ShareTable a besoin de 1 Go. Supprimez quelque chose ou videz la corbeille, puis rouvrez ce fichier.");
  public static readonly string NotStarted = In(
    "ShareTable couldn’t start. Open it again. If that doesn’t help, look whether your virus scanner reports something, and show somebody this text:",
    "ShareTable konnte nicht starten. Öffne es noch einmal. Wenn das nicht hilft, schau, ob dein Virenscanner etwas meldet, und zeig jemandem diesen Text:",
    "ShareTable n’a pas pu démarrer. Ouvrez-le de nouveau. Si cela n’aide pas, regardez si votre antivirus signale quelque chose, et montrez ce texte à quelqu’un :");
  public static readonly string NotWhole = In(
    "ShareTable is not whole any more. Open the setup file again and choose “Repair”. Your tables stay as they are.",
    "ShareTable ist nicht mehr vollständig. Öffne die Setup-Datei noch einmal und wähle „Reparieren“. Deine Tabellen bleiben, wie sie sind.",
    "ShareTable n’est plus complet. Rouvrez le fichier d’installation et choisissez « Réparer ». Vos tables restent telles quelles.");

  /// <summary>quiet: for tests and rehearsals, which show nothing on the screen.</summary>
  public static void Aloud(string text, string details, bool quiet) {
    string whole = details == null ? text : text + Environment.NewLine + Environment.NewLine + details;
    if (quiet) using (var error = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false))) error.WriteLine(whole);
    else MessageBox.Show(whole, "ShareTable", MessageBoxButtons.OK, MessageBoxIcon.Warning);
  }
}
