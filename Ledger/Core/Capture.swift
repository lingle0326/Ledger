import Foundation

enum Merchant {
    static let aliases = [
        "market lane coffee": "coffee", "market lane": "coffee",
        "woolworths": "groceries", "coles": "groceries", "aldi": "groceries",
        "uber eats": "dining", "ubereats": "dining", "uber": "transport",
        "anytime fitness": "fitness", "netflix": "subscriptions", "spotify": "subscriptions"
    ]
    static let prefix = #"^(?:(?:sq|square|paypal|tst|apple pay|eftpos) +)+"#
    static let suffix = #" +(?:(?:store|shop) +)?[0-9]{2,}$"#
    static func clean(_ raw: String) -> String {
        String(raw.prefix(120)).components(separatedBy: .whitespacesAndNewlines)
            .filter { !$0.isEmpty }.joined(separator: " ")
            .replacingOccurrences(of: #"(?:[0-9][ -]?){13,19}"#, with: "•", options: .regularExpression)
    }
    static func key(_ raw: String) -> String {
        let base = clean(raw).folding(options: [.diacriticInsensitive, .widthInsensitive], locale: Locale(identifier: "en_AU"))
            .lowercased().replacingOccurrences(of: #"[^\p{L}\p{N}]+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespaces)
        return base.replacingOccurrences(of: prefix, with: "", options: .regularExpression)
            .replacingOccurrences(of: suffix, with: "", options: .regularExpression)
    }
    static func match(_ raw: String, _ prefs: Preferences) -> Grouping? {
        let value = key(raw)
        func longest(_ rules: [String: String]) -> String? {
            rules.keys.filter { value == $0 || value.hasPrefix($0 + " ") }.max { $0.count < $1.count }
                .flatMap { rules[$0] }
        }
        guard let id = longest(prefs.rules) ?? longest(aliases),
              let group = prefs.group(id), !group.hidden else { return nil }
        return group
    }
}

extension Book {
    @discardableResult
    mutating func capture(amount: String?, merchant: String?, currency: String?, date: Date?, now: Date = Date()) -> Receipt.Status {
        let code = currency?.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() ?? ""
        guard code.isEmpty || code == "AUD" else {
            receipts.append(Receipt(date: now, status: .unsupported))
            return .unsupported
        }
        guard let cents = try? Money.parse(amount ?? "") else {
            receipts.append(Receipt(date: now, status: .missing))
            return .missing
        }
        let name = Merchant.clean(merchant ?? "")
        let when = date.flatMap { AU.valid($0) && $0 <= now ? $0 : nil } ?? now
        let category = Merchant.match(name, prefs)
        let key = Merchant.key(name)
        let duplicate = entries.contains {
            $0.kind == .expense && $0.method == .wallet && !$0.review && $0.cents == cents &&
            abs($0.date.timeIntervalSince(when)) <= 120 && Merchant.key($0.merchant) == key
        }
        let entry = Entry(date: when, cents: cents, merchant: name, category: category?.id,
                          fixed: category?.fixed ?? false, origin: .shortcut, review: duplicate)
        entries.append(entry)
        let status: Receipt.Status = duplicate ? .review : .saved
        receipts.append(Receipt(date: now, status: status, entryID: entry.id))
        return status
    }
}
