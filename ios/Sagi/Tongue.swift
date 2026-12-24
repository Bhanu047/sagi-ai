import Foundation
import NaturalLanguage

/// Which language a text is in, and small repairs of what was heard and what the AI wrote.
enum Tongue {
  private static let scripts: [(String, UInt32, UInt32)] = [("te", 0x0C00, 0x0C7F), ("hi", 0x0900, 0x097F), ("ta", 0x0B80, 0x0BFF), ("kn", 0x0C80, 0x0CFF), ("ml", 0x0D00, 0x0D7F), ("bn", 0x0980, 0x09FF), ("gu", 0x0A80, 0x0AFF), ("pa", 0x0A00, 0x0A7F), ("ar", 0x0600, 0x06FF), ("ru", 0x0400, 0x04FF), ("ja", 0x3040, 0x30FF), ("ko", 0xAC00, 0xD7AF), ("zh", 0x4E00, 0x9FFF), ("el", 0x0370, 0x03FF), ("he", 0x0590, 0x05FF), ("th", 0x0E00, 0x0E7F)]
  /// Two letters like "te", or nil when the text is too short to tell.
  static func of(_ s: String) -> String? {
    for (l, a, b) in scripts where s.unicodeScalars.filter({ $0.value >= a && $0.value <= b }).count > 2 {
      // Some languages share their letters, so the words decide.
      switch l { case "hi": return guess(s, [.hindi, .marathi], 0.6) ?? l; case "ar": return s.range(of: "[\u{0679}\u{0688}\u{0691}\u{06BA}\u{06C1}\u{06D2}]", options: .regularExpression) != nil ? "ur" : guess(s, [.arabic, .urdu, .persian], 0.6) ?? l; case "ru": return s.range(of: "[\u{0456}\u{0457}\u{0454}\u{0491}]", options: .regularExpression) != nil ? "uk" : guess(s, [.russian, .ukrainian, .bulgarian], 0.6) ?? l; default: return l }
    }
    let words = s.split(whereSeparator: { !$0.isLetter && $0 != "'" && $0 != "\u{2019}" }); if words.count < 3 || words.reduce(0, { $0 + $1.count }) < 10 { return nil }
    return guess(s, [], 0.7) }
  private static func guess(_ s: String, _ only: [NLLanguage], _ need: Double) -> String? { let r = NLLanguageRecognizer(); if !only.isEmpty { r.languageConstraints = only }; r.processString(s); guard let (l, p) = r.languageHypotheses(withMaximum: 1).first, p >= need else { return nil }; return String(l.rawValue.prefix(2)) }
  /// The full code that the iPhone uses for listening: the owner's own kind of English or Spanish first.
  static func code(_ l: String, _ mine: [String]) -> String { mine.first { $0.hasPrefix(l + "-") } ?? ["en": "en-US", "es": "es-MX", "pt": "pt-BR", "zh": "zh-CN", "fr": "fr-FR", "ar": "ar-SA"][l] ?? all.first { $0.0.hasPrefix(l + "-") }?.0 ?? l }
  static func name(_ l: String) -> String { Locale(identifier: "en_US").localizedString(forLanguageCode: l) ?? l }
  /// The small AI in the phone writes nonsense in these languages. Then Sagi says so, instead of answering. Hindi is good enough.
  static func cannot(_ l: String?) -> String? {
    guard let l, l != "hi", indian(l) else { return nil }
    return (l == "te" ? "నా ఫోన్‌లో ఉన్న చిన్న AI కి తెలుగు సరిగ్గా రాదు. మీ కంప్యూటర్‌లో Sagi ఆన్ చేయండి, అప్పుడు నేను తెలుగులో బాగా మాట్లాడతాను.\n\n" : "") + "For " + name(l) + " I need Sagi on your computer. The small AI in the phone makes too many mistakes in it. Turn the computer on, and ask again."
  }
  /// The same sentence three times: the AI is stuck. Everything from the second one on goes away.
  static func stuck(_ t: String) -> String? {
    var n: [String: Int] = [:], end: [String: String.Index] = [:], cut: String.Index? = nil
    t.enumerateSubstrings(in: t.startIndex..., options: .bySentences) { s, r, _, stop in
      let k = (s ?? "").trimmingCharacters(in: .whitespacesAndNewlines); guard k.count > 14 else { return }
      n[k, default: 0] += 1; if n[k] == 1 { end[k] = r.upperBound }; if n[k] == 3 { cut = end[k]; stop = true }
    }
    return cut.map { String(t[..<$0]).trimmingCharacters(in: .whitespacesAndNewlines) }
  }
  static func indian(_ l: String?) -> Bool { ["te", "hi", "ta", "kn", "ml", "bn", "gu", "pa", "mr"].contains(l ?? "") }

  /// The language that the owner asks for by name: "speak in Kannada", "Tamil lo cheppu". Nil when they ask for none.
  private static let names: [(String, String, String)] = [("te", "telugu", "తెలుగు|తెలుగ|தெலுங்கு|தெலுகு|ತೆಲುಗು|തെലുങ്ക്|तेलुगु|तेलुगू"), ("hi", "hindi", "హిందీ|హింది|இந்தி|ஹிந்தி|ಹಿಂದಿ|ഹിന്ദി|हिंदी|हिन्दी"), ("ta", "tamil", "తమిళ|తమిల|தமிழ|தமிள|ತಮಿಳ|തമിഴ|तमिल"), ("kn", "kannada", "కన్నడ|కనడ|கன்னட|ಕನ್ನಡ|കന്നഡ|कन्नड"), ("ml", "malayalam", "మలయాళ|మలయాల|மலையாள|ಮಲಯಾಳ|മലയാള|मलयालम"), ("mr", "marathi", "మరాఠీ|मराठी"), ("bn", "bengali|bangla", "బెంగాలీ|বাংলা|बंगाली"), ("gu", "gujarati", "గుజరాతీ|ગુજરાતી|गुजराती"), ("pa", "punjabi", "పంజాబీ|ਪੰਜਾਬੀ|पंजाबी"), ("en", "english", "ఇంగ్లీష్|ఇంగ్లీషు|ఇంగలీష్|ஆங்கில|ಇಂಗ್ಲಿಷ್|ಇಂಗ್ಲೀಷ್|ഇംഗ്ലീഷ്|अंग्रेजी|अंग्रेज़ी|इंग्लिश"), ("es", "spanish|español", ""), ("fr", "french|français", ""), ("de", "german|deutsch", ""), ("it", "italian|italiano", ""), ("pt", "portuguese|português", ""), ("nl", "dutch", ""), ("pl", "polish", ""), ("ru", "russian", ""), ("uk", "ukrainian", ""), ("zh", "chinese|mandarin", ""), ("ja", "japanese", ""), ("ko", "korean", ""), ("ar", "arabic", ""), ("tr", "turkish", ""), ("ur", "urdu", ""), ("vi", "vietnamese", "")]
  static func asked(_ s: String) -> String? {
    let o: String.CompareOptions = [.regularExpression, .caseInsensitive]; if s.count > 300 || s.range(of: #"\b(?:translat\w*|how (?:do|does|to|can|would)\b.{0,30}\b(?:say|write|call)|mean|word for|learn|teach|convert)\b"#, options: o) != nil { return nil }
    var best: (String, String.Index)?
    for (l, en, own) in names {
      if let r = s.range(of: #"\b(?:in|speak|talk|use) (?:only |pure |proper |good |simple )?(?:"# + en + #")\b"#, options: o), s[..<r.lowerBound].range(of: #"\bnot (?:in |speak )?$"#, options: o) == nil, best == nil || r.lowerBound > best!.1 { best = (l, r.lowerBound) }
      if !own.isEmpty, let r = s.range(of: "(?:" + own + #")[\u0900-\u0D7F]*?\s?(?:లో|లోనే|లా|ల్లో|ல|லே|ல்|ಲ್ಲಿ|ದಲ್ಲಿ|ത്തിൽ|ിൽ|में)(?![\u0900-\u0D7F])|(?:"# + own + #")[\u0900-\u0D7F]*\s*(?:మాట్లాడ|చెప్ప|పేస|பேச|பேசு|சொல்ல|ಮಾತಾಡ|ಮಾತನಾಡ|ಹೇಳ|സംസാരിക്ക|പറയ|बोल|बात)|(?:ఇన్|இன்|इन)\s+(?:"# + own + ")", options: .regularExpression), s[r.upperBound...].range(of: #"^[\u0900-\u0D7F]*\s*(?:కాదు|नहीं|வேண்டாம்|ಬೇಡ)"#, options: .regularExpression) == nil, best == nil || r.lowerBound > best!.1 { best = (l, r.lowerBound) }
    }
    return best?.0 }
  /// "Speak slower": -1, "faster": 1, or 0 when it is about something else.
  static func pace(_ s: String) -> Int { if s.count > 60 { return 0 }; let o: String.CompareOptions = [.regularExpression, .caseInsensitive], t = s.trimmingCharacters(in: CharacterSet(charactersIn: " .!?\n"))
    if t.range(of: #"^(?:please )?(?:(?:speak|talk|read)(?: it| to me)? )?(?:a (?:little |bit )?(?:bit )?|more |much )*(?:slower|slowly|slow down)(?: please)?$|^(?:(?:you(?:'| a)re|(?:your |the )?voice is|it(?:'s| is)) )?too (?:fast|quick|speed)$|నెమ్మదిగా|మెల్లగా|మెల్లిగా|స్లోగా|மெதுவா|ನಿಧಾನ|പതുക്കെ|धीरे"#, options: o) != nil { return -1 }
    return t.range(of: #"^(?:please )?(?:(?:speak|talk|read)(?: it| to me)? )?(?:a (?:little |bit )?(?:bit )?|more |much )*(?:faster|quicker)(?: please)?$|^(?:(?:you(?:'| a)re|(?:your |the )?voice is|it(?:'s| is)) )?too slow$"#, options: o) != nil ? 1 : 0 }
  /// Endings that help nobody: "What do you want? Tell me."
  private static let more = #"\s*[^.!?\n।]*(?:ఏం కావాలి|ఏమి కావాలి|ఏం కావాలో|ఏం చేయాలి|ఏమైనా (?:help|హెల్ప్|సహాయం|ప్రాబ్లం)|help కావాలా|సహాయం కావాల|తెలుసుకోవాలా|తెలుసుకోవాలంటే|సిద్ధంగా ఉన్నాను|రెడీగా ఉన్నాను|என்ன (?:வேணும்|உதவி)|உதவி வேணும்|ಏನು ಬೇಕು|ಸಹಾಯ ಬೇಕ|സഹായം വേണ|और कुछ (?:जानना|चाहिए)|क्या मदद|मदद चाहिए|(?:is there )?anything else (?:I can|you)|let me know if you|how else can i help|how can i (?:help|assist) you)[^.!?\n।]*[.!?।]?\s*$"#
  static func ending(_ s: String) -> String { let t = swap(s, more, "").trimmingCharacters(in: .whitespacesAndNewlines); return t.count > 14 ? t : s }

  private static func swap(_ s: String, _ p: String, _ t: String) -> String { s.replacingOccurrences(of: p, with: t, options: [.regularExpression, .caseInsensitive]) }
  /// Words that the phone often hears wrong.
  static func heard(_ s: String) -> String {
    let t = swap(s, #"\b(?:tel+ug[ro]o?|tal+ug[ou]|telegu|telugro)\b"#, "Telugu")
    return swap(t, #"\b((?:speak|talk|answer|reply|respond|continue|explain|say (?:it|this|that))(?: (?:(?:to|with) (?:me|us)|it|this|that|back|only|everything|now))* in )(?:telegram|telegraph[ys]?|telly ?gu)\b"#, "$1Telugu").replacingOccurrences(of: #"\b((?:speak|talk|answer|reply|respond)(?: (?:(?:to|with) (?:me|us)|it|this|that|back|only|now))* in |karnataka in )canada\b"#, with: "$1Kannada", options: [.regularExpression, .caseInsensitive]) }
  /// What the owner wants to hear to the end: a poem, a story, a joke.
  static func whole(_ s: String) -> Bool { s.range(of: #"\b(?:story|stories|poems?|poetry|verse|joke|song|prayer|shloka|sloka|recite)\b|పద్య|కవిత|కథ|జోక్|పాట|శ్లోక|చదువు|చదివి|చదవ|వినిపించ|कविता|कहानी|चुटकुल|श्लोक|सुना"#, options: [.regularExpression, .caseInsensitive]) != nil }
  /// "Read it" means the last answer once more.
  static func again(_ s: String) -> Bool { let t = s.lowercased().trimmingCharacters(in: CharacterSet(charactersIn: " ?.!\u{0964}\n")); return t.range(of: #"^(?:please )?(?:read|recite|say|repeat)(?: (?:it|this|that|the (?:poem|story|text|verse|message|list|recipe)))(?: (?:to me|for me|aloud|out|out loud|again|loud|loudly|please))*$|^(?:(?:దాన్ని|దానిని|అది|ఇది|ఆ|ఈ|పద్యం|కవిత|కథ|మళ్ళీ|మళ్లీ|ఒకసారి|నాకు|పైకి)[ ,]+)*(?:చదువు|చదవండి|చదవవా|చదివి ?వినిపించు|వినిపించు)$|^(?:(?:इसे|उसे|यह|कविता|कहानी|फिर से|मुझे)[ ,]+)*(?:पढ़ो|पढ़ो|पढ़कर सुनाओ|सुनाओ)$"#, options: .regularExpression) != nil }

  /// Takes out notes that belong to the app, an English copy after an answer in another language, and letters of a neighbour language.
  static func neat(_ s: String, _ l: String?) -> String {
    var t = swap(s, #"\s*\(\s*(?:followed by|follow this|write (?:the|your) whole answer|answer in the language|from the sagi app|spoken:|this message is in)[^)\n]*(?:\)|$)"#, "")
    t = swap(t, #"(?:\(\s*)?\[(?:App|Tool|System)[^\]\n:]{0,20}:[^\]\n]*(?:\]\s*\)?|$)"#, ""); t = swap(t, #"(?m)(^|\s)\(\s*\)(?=\s*$)"#, "$1")
    t = swap(t, #"\s*(?:\*+)?(?:Follow (?:this|it)|I (?:will )?follow (?:this|it))[^.\n]{0,20}\bnever write (?:it|this) down[.!]?(?:\*+)?"#, "")
    if indian(l) { t = t.replacingOccurrences(of: #"\s*\((?=[A-Z])[^()\u0900-\u0D7F]{12,}(?:\)|$)"#, with: "", options: .regularExpression); t = swap(t, #"\n+\s*(?:English|Translation)\s*:[\s\S]*$"#, "") }
    if let (from, to) = ["te": (UInt32(0x900), UInt32(0xC00)), "hi": (UInt32(0xC00), UInt32(0x900))][l ?? ""] {
      t = String(String.UnicodeScalarView(t.unicodeScalars.compactMap { c -> Unicode.Scalar? in let x = c.value; if x > from, x < from + 0x70, x != 0x964, x != 0x965 { return x - from == 0x3C ? nil : Unicode.Scalar(x - from + to) }; return c })) }
    return owner(t, l) }
  /// The creator's name in the letters that say it right.
  static func owner(_ s: String, _ l: String?) -> String { guard let n = ["te": ("భాను", "వేజండ్ల"), "hi": ("भानु", "वेजंड्ला")][l ?? ""] else { return s }; return s.replacingOccurrences(of: #"\bBhanu(?= Vejendla\b)"#, with: n.0, options: .regularExpression).replacingOccurrences(of: #"\bVejendla\b"#, with: n.1, options: .regularExpression) }

  /// The languages to choose from. A fixed list: asking the iPhone for its own list can take long, and Sagi must not wait for it.
  /// When an iPhone cannot hear one of them, Sagi says so when it is used.
  static let all: [(String, String)] = "ar-SA Arabic|ca-ES Catalan|cs-CZ Czech|da-DK Danish|de-DE German|el-GR Greek|en-AU English (Australia)|en-CA English (Canada)|en-GB English (UK)|en-IE English (Ireland)|en-IN English (India)|en-NZ English (New Zealand)|en-SG English (Singapore)|en-US English (US)|en-ZA English (South Africa)|es-ES Spanish (Spain)|es-MX Spanish (Mexico)|es-US Spanish (US)|fi-FI Finnish|fr-CA French (Canada)|fr-FR French|he-IL Hebrew|hi-IN Hindi|hr-HR Croatian|hu-HU Hungarian|id-ID Indonesian|it-IT Italian|ja-JP Japanese|kn-IN Kannada|ko-KR Korean|ml-IN Malayalam|mr-IN Marathi|ms-MY Malay|nb-NO Norwegian|nl-NL Dutch|pa-IN Punjabi|pl-PL Polish|pt-BR Portuguese (Brazil)|pt-PT Portuguese (Portugal)|ro-RO Romanian|ru-RU Russian|sk-SK Slovak|sv-SE Swedish|ta-IN Tamil|te-IN Telugu|th-TH Thai|tr-TR Turkish|uk-UA Ukrainian|ur-IN Urdu|vi-VN Vietnamese|yue-HK Cantonese|zh-CN Chinese|zh-TW Chinese (Taiwan)|bn-IN Bengali|gu-IN Gujarati".split(separator: "|").map { let p = $0.split(separator: " ", maxSplits: 1); return (String(p[0]), String(p[1])) }.sorted { $0.1 < $1.1 }
  /// The first time: the languages that the owner uses on the phone.
  static func mine() -> (String, String) {
    func find(_ p: String) -> String? { let q = p.split(separator: "-"), l = String(q[0]), r = q.count > 1 ? String(q.last!) : ""; return all.first { $0.0 == l + "-" + r }?.0 ?? all.first { $0.0.hasPrefix(l + "-") }?.0 }
    let l = Locale.preferredLanguages, en = l.first { $0.hasPrefix("en") }.flatMap(find) ?? "en-US", other = l.first { !$0.hasPrefix("en") }.flatMap(find) ?? ""
    if let a = l.first, !a.hasPrefix("en"), !other.isEmpty { return (other, en) }; return (en, other) }

  private static let hi = ["en": "Good morning|Good afternoon|Good evening", "es": "Buenos d\u{ed}as|Buenas tardes|Buenas noches", "fr": "Bonjour|Bonjour|Bonsoir", "de": "Guten Morgen|Guten Tag|Guten Abend", "it": "Buongiorno|Buon pomeriggio|Buonasera", "pt": "Bom dia|Boa tarde|Boa noite", "nl": "Goedemorgen|Goedemiddag|Goedenavond", "pl": "Dzie\u{144} dobry|Dzie\u{144} dobry|Dobry wiecz\u{f3}r", "sv": "God morgon|God eftermiddag|God kv\u{e4}ll", "tr": "G\u{fc}nayd\u{131}n|\u{130}yi g\u{fc}nler|\u{130}yi ak\u{15f}amlar", "id": "Selamat pagi|Selamat siang|Selamat malam", "ru": "Доброе утро|Добрый день|Добрый вечер", "ja": "おはようございます|こんにちは|こんばんは", "ko": "좋은 아침이에요|안녕하세요|좋은 저녁이에요", "zh": "早上好|下午好|晚上好"]
  static func hello(_ name: String, _ language: String = "en") -> String { let h = Calendar.current.component(.hour, from: Date()), l = (hi[String(language.prefix(2))] ?? hi["en"]!).components(separatedBy: "|"); return l[h < 12 ? 0 : h < 17 ? 1 : 2] + (name.isEmpty ? "" : ", " + name) }
}
