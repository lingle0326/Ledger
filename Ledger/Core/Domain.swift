import Foundation

typealias Cents = Int64

enum LedgerError: String, LocalizedError {
    case amount = "Use a positive AUD amount with at most two decimal places."
    case currency = "Only AUD is supported. Check the currency in Shortcuts."
    case storage = "Could not save on this iPhone. Check available storage and unlock the device."
    case invalid = "Invalid data. Check dates, categories, amounts and duplicate IDs."
    case missing = "This item has changed. Reopen it and try again."
    case name = "Enter a unique name."
    case merchant = "Enter a merchant to save a rule."
    case archive = "Invalid, unsupported or damaged Ledger backup."
    case conflict = "Restore stopped. An existing ID contains different data."
    var errorDescription: String? { rawValue }
}

enum Money {
    static let limit: Cents = 99_999_999_999
    static let pattern = #"^(?:(?:AUD|A\$|\$)\s*)?([0-9]{1,9}|[0-9]{1,3}(?:,[0-9]{3}){1,2})(?:\.([0-9]{1,2}))?(?:\s+AUD)?$"#
    static func parse(_ raw: String) throws -> Cents {
        guard raw.utf8.count <= 128 else { throw LedgerError.amount }
        let input = raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased()
        guard input.count <= 40, input.range(of: pattern, options: .regularExpression) != nil
        else { throw LedgerError.amount }
        let value = input.replacingOccurrences(of: "AUD", with: "")
            .replacingOccurrences(of: "$", with: "").replacingOccurrences(of: "A", with: "")
            .replacingOccurrences(of: ",", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
        let parts = value.components(separatedBy: ".")
        guard let whole = Int64(parts[0]), let fraction = Int64(((parts.count == 2 ? parts[1] : "") + "00").prefix(2))
        else { throw LedgerError.amount }
        let cents = whole * 100 + fraction
        guard (1...limit).contains(cents) else { throw LedgerError.amount }
        return cents
    }
    static func input(_ cents: Cents?) -> String {
        guard let cents else { return "" }
        return "\(cents / 100)." + String(format: "%02d", Int(cents % 100))
    }
    private static let currencyFormatter: NumberFormatter = {
        let formatter = NumberFormatter()
        formatter.locale = Locale(identifier: "en_AU")
        formatter.numberStyle = .currency
        formatter.currencyCode = "AUD"
        formatter.currencySymbol = "$"
        return formatter
    }()
    static func display(_ cents: Cents) -> String {
        return currencyFormatter.string(from: NSDecimalNumber(decimal: Decimal(cents) / 100)) ?? "\(cents)¢"
    }
}

enum AU {
    static var calendar: Calendar {
        var cal = Calendar(identifier: .gregorian)
        cal.locale = Locale(identifier: "en_AU")
        cal.timeZone = TimeZone(identifier: "Australia/Melbourne")!
        cal.firstWeekday = 2
        return cal
    }
    static func month(_ date: Date) -> Date { calendar.dateInterval(of: .month, for: date)!.start }
    static func day(_ date: Date) -> Date { calendar.startOfDay(for: date) }
    static func add(_ component: Calendar.Component, _ amount: Int, _ date: Date) -> Date {
        calendar.date(byAdding: component, value: amount, to: date)!
    }
    static func format(_ date: Date, _ pattern: String = "MMM yyyy") -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_AU")
        f.calendar = calendar
        f.timeZone = calendar.timeZone
        f.dateFormat = pattern
        return f.string(from: date)
    }
    static func key(_ date: Date) -> String { format(date, "yyyy-MM") }
    static func valid(_ date: Date) -> Bool {
        date.timeIntervalSince1970 >= 0 && date.timeIntervalSince1970 < 4_102_444_800
    }
}

enum Kind: String, Codable, CaseIterable { case expense = "Expense", income = "Income", refund = "Refund" }
enum Method: String, Codable, CaseIterable { case wallet = "Apple Pay", card = "Card", cash = "Cash", bank = "Transfer", other = "Other" }
enum Origin: String, Codable { case shortcut = "Shortcut", manual = "Manual" }

struct Entry: Identifiable, Codable, Equatable {
    var id = UUID()
    var date: Date
    var cents: Cents
    var merchant: String
    var category: String?
    var fixed = false
    var kind = Kind.expense
    var method = Method.wallet
    var origin = Origin.manual
    var review = false
    var title: String { merchant.isEmpty ? "Unknown merchant" : merchant }
    var net: Cents {
        if review || kind == .income { return 0 }
        return kind == .refund ? -cents : cents
    }
}

struct Grouping: Identifiable, Codable, Equatable {
    var id: String
    var name: String
    var symbol = "tag"
    var hidden = false
    var fixed = false
    static let defaults: [Grouping] = [
        .init(id: "coffee", name: "Coffee", symbol: "cup.and.saucer"),
        .init(id: "dining", name: "Dining", symbol: "fork.knife"),
        .init(id: "groceries", name: "Groceries", symbol: "basket"),
        .init(id: "transport", name: "Transport", symbol: "tram"),
        .init(id: "rent", name: "Rent", symbol: "house", fixed: true),
        .init(id: "utilities", name: "Utilities", symbol: "bolt", fixed: true),
        .init(id: "shopping", name: "Shopping", symbol: "bag"),
        .init(id: "fitness", name: "Fitness", symbol: "figure.run", fixed: true),
        .init(id: "education", name: "Education", symbol: "book"),
        .init(id: "entertainment", name: "Entertainment", symbol: "ticket"),
        .init(id: "subscriptions", name: "Subscriptions", symbol: "repeat", fixed: true),
        .init(id: "other", name: "Other", symbol: "ellipsis.circle")
    ]
}

struct Plan: Codable, Equatable {
    var total: Cents?
    var fixed: Cents?
    var daily: Cents?
    var limits: [String: Cents] = [:]
}

struct Preferences: Codable, Equatable {
    var categories = Grouping.defaults
    var rules: [String: String] = [:]
    var plans: [String: Plan] = [:]
    var appearance = "System"
    var cover = true
    var mask = false
    func group(_ id: String?) -> Grouping? { categories.first { $0.id == id } }
    func plan(_ date: Date) -> Plan {
        let key = AU.key(date)
        return plans.keys.filter { $0 <= key }.max().flatMap { plans[$0] } ?? Plan()
    }
}

struct Receipt: Codable, Identifiable, Equatable {
    enum Status: String, Codable {
        case saved = "Recorded", review = "Check duplicate", missing = "Amount missing or invalid"
        case unsupported = "Unsupported currency", test = "Connection test passed"
    }
    var id = UUID()
    var date = Date()
    var status: Status
    var entryID: UUID?
}

struct Book: Codable, Equatable {
    var entries: [Entry] = []
    var receipts: [Receipt] = []
    var prefs = Preferences()
}
