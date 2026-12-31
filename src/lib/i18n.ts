export type Lang = "en" | "fr" | "de";

const LANG_KEY = "huenit-lang";

const en = {
  "app.name": "robotdriver",
  "nav.home": "Home",
  "nav.jog": "Jog",
  "nav.tools": "Tools",
  "nav.diagnostics": "Diagnostics",
  "nav.help": "Help",
  "connect.title": "Connect",
  "connect.usb": "Connect USB",
  "connect.ble": "Connect Bluetooth",
  "connect.allowBle": "Allow Bluetooth",
  "connect.reconnectBle": "Reconnect Bluetooth",
  "connect.phone": "USB (phone)",
  "connect.camera": "Camera USB",
  "connect.mock": "Mock arm",
  "design.title": "Design",
  "design.photo": "Photo",
  "design.gallery": "Gallery",
  "design.file": "File",
  "design.text": "Text",
  "design.shape": "Shape",
  "design.qr": "QR",
  "style.sketch": "Sketch",
  "style.line": "Line drawing",
  "style.solid": "Solid",
  "style.soft": "Soft shading",
  "style.dots": "Shaded dots",
  "style.outlineLine": "Outline line",
  "style.filled": "Filled",
  "style.sketchTip": "Pencil-like edges for drawings and faces.",
  "style.lineTip": "Best for logos and clean edges.",
  "style.solidTip": "Black and white fill for stamps and bold shapes.",
  "style.softTip": "Power changes with tone. Best on pale wood.",
  "style.dotsTip": "Dots need fine detail and a slow speed.",
  "style.help": "On this 2.5 W laser, Line drawing suits logos, text outlines, and leather or wood marks. Sketch suits pencil drawings. Solid suits stamps and high-contrast art. Soft shading suits photos on pale wood at a slower speed. Shaded dots can show photo tone, but only with fine detail and a slow speed. Start with Line drawing or Solid for most pictures.",
  "place.title": "Placement",
  "place.confirm": "Confirm",
  "burn.title": "Burn",
  "burn.go": "Burn",
  "burn.stop": "Stop",
  "camera.title": "Camera",
  "camera.connect": "Connect camera",
  "camera.mock": "Try mock camera",
  "camera.backup": "Save backup",
  "camera.install": "Install camera bridge",
  "camera.check": "Check bridge version",
  "camera.restore": "Restore original camera software",
  "camera.zip": "Download bridge files (.zip)",
  "help.tutorial": "Show tutorial",
  "help.resetTutorial": "Reset tutorial",
  "help.about": "About & credits",
  "help.language": "Language",
  "tour.next": "Next",
  "tour.back": "Back",
  "tour.skip": "Skip",
  "tour.done": "Done",
  "about.disclaimer": "robotdriver is unofficial. It is not affiliated with HUENIT.",
  "about.safety": "Class 4 laser. Wear goggles. Keep the beam path clear.",
} as const;

export type MessageKey = keyof typeof en;

const fr: Record<MessageKey, string> = {
  "app.name": "robotdriver",
  "nav.home": "Accueil",
  "nav.jog": "Jog",
  "nav.tools": "Outils",
  "nav.diagnostics": "Diagnostics",
  "nav.help": "Aide",
  "connect.title": "Connexion",
  "connect.usb": "USB",
  "connect.ble": "Bluetooth",
  "connect.allowBle": "Autoriser le Bluetooth",
  "connect.reconnectBle": "Reconnecter le Bluetooth",
  "connect.phone": "USB (téléphone)",
  "connect.camera": "USB caméra",
  "connect.mock": "Bras simulé",
  "design.title": "Motif",
  "design.photo": "Photo",
  "design.gallery": "Galerie",
  "design.file": "Fichier",
  "design.text": "Texte",
  "design.shape": "Forme",
  "design.qr": "QR",
  "style.sketch": "Croquis",
  "style.line": "Dessin au trait",
  "style.solid": "Aplat",
  "style.soft": "Ombrage doux",
  "style.dots": "Points ombrés",
  "style.outlineLine": "Trait de contour",
  "style.filled": "Plein",
  "style.sketchTip": "Traits de crayon pour dessins et visages.",
  "style.lineTip": "Idéal pour logos et contours nets.",
  "style.solidTip": "Aplat noir et blanc pour tampons et formes franches.",
  "style.softTip": "La puissance suit le ton. Mieux sur bois clair.",
  "style.dotsTip": "Les points demandent du détail fin et une vitesse lente.",
  "style.help": "Avec ce laser 2,5 W, le dessin au trait convient aux logos, contours et marques sur cuir ou bois. Le croquis convient aux dessins au crayon. L’aplat convient aux tampons. L’ombrage doux convient aux photos sur bois clair, plus lentement. Les points ombrés demandent du détail fin et une vitesse lente. Commencez par le dessin au trait ou l’aplat.",
  "place.title": "Placement",
  "place.confirm": "Confirmer",
  "burn.title": "Gravure",
  "burn.go": "Graver",
  "burn.stop": "Arrêt",
  "camera.title": "Caméra",
  "camera.connect": "Connecter la caméra",
  "camera.mock": "Essayer la caméra simulée",
  "camera.backup": "Enregistrer la sauvegarde",
  "camera.install": "Installer le pont caméra",
  "camera.check": "Vérifier la version",
  "camera.restore": "Restaurer le logiciel d’origine",
  "camera.zip": "Télécharger les fichiers (.zip)",
  "help.tutorial": "Afficher le tutoriel",
  "help.resetTutorial": "Réinitialiser le tutoriel",
  "help.about": "À propos et crédits",
  "help.language": "Langue",
  "tour.next": "Suivant",
  "tour.back": "Retour",
  "tour.skip": "Passer",
  "tour.done": "Terminé",
  "about.disclaimer": "robotdriver n’est pas officiel. Il n’est pas affilié à HUENIT.",
  "about.safety": "Laser de classe 4. Portez des lunettes. Gardez le trajet du faisceau libre.",
};

const de: Record<MessageKey, string> = {
  "app.name": "robotdriver",
  "nav.home": "Start",
  "nav.jog": "Jog",
  "nav.tools": "Werkzeuge",
  "nav.diagnostics": "Diagnose",
  "nav.help": "Hilfe",
  "connect.title": "Verbinden",
  "connect.usb": "USB verbinden",
  "connect.ble": "Bluetooth verbinden",
  "connect.allowBle": "Bluetooth erlauben",
  "connect.reconnectBle": "Bluetooth erneut verbinden",
  "connect.phone": "USB (Telefon)",
  "connect.camera": "Kamera-USB",
  "connect.mock": "Mock-Arm",
  "design.title": "Motiv",
  "design.photo": "Foto",
  "design.gallery": "Galerie",
  "design.file": "Datei",
  "design.text": "Text",
  "design.shape": "Form",
  "design.qr": "QR",
  "style.sketch": "Skizze",
  "style.line": "Strichzeichnung",
  "style.solid": "Fläche",
  "style.soft": "Weiche Schattierung",
  "style.dots": "Schattenpunkte",
  "style.outlineLine": "Umrisslinie",
  "style.filled": "Gefüllt",
  "style.sketchTip": "Bleistiftkanten für Zeichnungen und Gesichter.",
  "style.lineTip": "Am besten für Logos und klare Kanten.",
  "style.solidTip": "Schwarz-weiße Fläche für Stempel und kräftige Formen.",
  "style.softTip": "Die Leistung folgt dem Ton. Am besten auf hellem Holz.",
  "style.dotsTip": "Punkte brauchen feine Details und langsames Tempo.",
  "style.help": "Bei diesem 2,5-W-Laser eignet sich die Strichzeichnung für Logos, Konturen und Zeichen auf Leder oder Holz. Die Skizze passt zu Bleistiftzeichnungen. Die Fläche passt zu Stempeln. Weiche Schattierung passt zu Fotos auf hellem Holz, langsamer. Schattenpunkte brauchen feine Details und langsames Tempo. Beginnen Sie meist mit Strichzeichnung oder Fläche.",
  "place.title": "Platzierung",
  "place.confirm": "Bestätigen",
  "burn.title": "Brennen",
  "burn.go": "Brennen",
  "burn.stop": "Stopp",
  "camera.title": "Kamera",
  "camera.connect": "Kamera verbinden",
  "camera.mock": "Mock-Kamera testen",
  "camera.backup": "Sicherung speichern",
  "camera.install": "Kamerabrücke installieren",
  "camera.check": "Brückenversion prüfen",
  "camera.restore": "Originalsoftware wiederherstellen",
  "camera.zip": "Brückendateien laden (.zip)",
  "help.tutorial": "Tutorial zeigen",
  "help.resetTutorial": "Tutorial zurücksetzen",
  "help.about": "Über & Credits",
  "help.language": "Sprache",
  "tour.next": "Weiter",
  "tour.back": "Zurück",
  "tour.skip": "Überspringen",
  "tour.done": "Fertig",
  "about.disclaimer": "robotdriver ist inoffiziell und nicht mit HUENIT verbunden.",
  "about.safety": "Laser der Klasse 4. Schutzbrille tragen. Strahlweg freihalten.",
};

const tables: Record<Lang, Record<MessageKey, string>> = { en, fr, de };

let current: Lang = "en";

export function currentLang(): Lang {
  return current;
}

export function t(key: MessageKey): string {
  return tables[current][key] || en[key];
}

export function setLang(lang: Lang): void {
  current = lang;
  localStorage.setItem(LANG_KEY, lang);
  applyI18n();
}

export function loadLang(): Lang {
  const saved = localStorage.getItem(LANG_KEY);
  current = saved === "fr" || saved === "de" ? saved : "en";
  return current;
}

export function applyI18n(root: ParentNode = document): void {
  for (const node of root.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = node.dataset.i18n as MessageKey;
    if (key in en) node.textContent = t(key);
  }
  for (const node of root.querySelectorAll<HTMLElement>("[data-i18n-help]")) {
    const key = node.dataset.i18nHelp as MessageKey;
    if (key in en) node.dataset.help = t(key);
  }
  document.documentElement.lang = current;
}

export function messageKeys(): MessageKey[] {
  return Object.keys(en) as MessageKey[];
}
