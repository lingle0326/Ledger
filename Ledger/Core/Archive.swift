import Foundation

struct Archive: Codable {
    var version = 1
    var currency = "AUD"
    var created = Date()
    var book: Book

    static func encode(_ data: Book) throws -> Data {
        try data.validate()
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys]
        let bytes = try encoder.encode(Archive(book: data))
        guard bytes.count <= 64 * 1024 * 1024 else { throw LedgerError.archive }
        return bytes
    }

    static func read(_ data: Data) throws -> Book {
        guard data.count <= 64 * 1024 * 1024,
              let archive = try? JSONDecoder().decode(Archive.self, from: data),
              archive.version == 1, archive.currency == "AUD", AU.valid(archive.created)
        else { throw LedgerError.archive }
        try archive.book.validate()
        guard archive.book.entries.allSatisfy({ Merchant.clean($0.merchant) == $0.merchant }) else {
            throw LedgerError.archive
        }
        return archive.book
    }

    static func csv(_ data: Book) -> Data {
        let header = "id,melbourne_time,kind,amount_aud,merchant,category,spending_type,method,source,duplicate_review"
        func field(_ value: String) -> String {
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            let guardPrefix = trimmed.first.map { "=+-@".contains($0) } == true || value.first == "\t" || value.first == "\r"
            return "\"" + (guardPrefix ? "'" : "") + value.replacingOccurrences(of: "\"", with: "\"\"") + "\""
        }
        var lines = [header]
        for row in data.entries {
            let fields: [String] = [
                row.id.uuidString, AU.format(row.date, "yyyy-MM-dd'T'HH:mm:ssXXX"),
                row.kind.rawValue, Money.input(row.cents), row.merchant, data.prefs.group(row.category)?.name ?? "",
                row.fixed ? "Fixed" : "Everyday", row.method.rawValue, row.origin.rawValue,
                row.review ? "yes" : "no"
            ]
            lines.append(fields.map(field).joined(separator: ","))
        }
        return Data(("\u{FEFF}" + lines.joined(separator: "\r\n") + "\r\n").utf8)
    }
}

extension Book {
    mutating func save(_ draft: Entry, replacing original: Entry?, remember: Bool) throws {
        var row = draft
        row.merchant = Merchant.clean(row.merchant)
        if remember, let category = row.category {
            let key = Merchant.key(row.merchant)
            guard !key.isEmpty else { throw LedgerError.merchant }
            prefs.rules[key] = category
        }
        if let original {
            guard let i = entries.firstIndex(of: original), original.id == row.id else { throw LedgerError.missing }
            entries[i] = row
        } else {
            guard !entries.contains(where: { $0.id == row.id }) else { throw LedgerError.conflict }
            entries.append(row)
        }
    }

    mutating func remove(_ row: Entry) throws {
        guard let index = entries.firstIndex(of: row) else { throw LedgerError.missing }
        entries.remove(at: index)
    }

    mutating func restore(_ incoming: Book, expected: Book) throws {
        guard self == expected else { throw LedgerError.missing }
        try incoming.validate()
        self = incoming
    }
}
