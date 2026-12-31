import Foundation

struct Breakdown: Identifiable {
    let id: String
    let name: String
    let value: Cents
}

enum Period: String, CaseIterable {
    case day = "Daily", week = "Weekly", month = "Monthly"
}

struct Point: Identifiable {
    var id: Date
    var cents: Cents
}

struct Report {
    let month: Date
    let end: Date
    let elapsed: Int
    let days: Int
    let entries: [Entry]
    let prior: [Entry]
    let prefs: Preferences
    let plan: Plan

    init(_ book: Book, month selected: Date, now: Date = Date()) {
        let start = AU.month(selected)
        let next = AU.add(.month, 1, start)
        let previous = AU.add(.month, -1, start)
        let length = AU.calendar.range(of: .day, in: .month, for: start)!.count
        let count = now < start ? 0 : (now >= next ? length : AU.calendar.component(.day, from: now))
        let stop = min(next, AU.add(.day, count, start))
        let previousStop = now >= next ? start : min(start, AU.add(.day, count, previous))
        month = start
        end = stop
        days = length
        elapsed = count
        entries = book.entries.filter { $0.date >= start && $0.date < stop && $0.date <= now && !$0.review }
        prior = book.entries.filter { $0.date >= previous && $0.date < previousStop && !$0.review }
        prefs = book.prefs
        plan = book.prefs.plan(start)
    }

    static func net(_ entries: [Entry]) -> Cents { entries.reduce(0) { $0 + $1.net } }
    var total: Cents { Self.net(entries) }
    var fixed: Cents { Self.net(entries.filter(\.fixed)) }
    var daily: Cents { total - fixed }
    var previous: Cents { Self.net(prior) }
    var comparison: Cents? { prior.contains { $0.kind != .income } ? total - previous : nil }
    var average: Cents { elapsed == 0 ? 0 : Self.divide(daily, by: Cents(elapsed)) }
    static func divide(_ x: Cents, by y: Cents) -> Cents {
        (x + (x >= 0 ? y / 2 : -(y / 2))) / y
    }
    var forecast: Cents? {
        guard elapsed > 0, entries.contains(where: { $0.kind != .income }) else { return nil }
        if elapsed == days { return total }
        // Project positive everyday net spend. Fixed costs and a net credit are never multiplied.
        let variable = max(0, daily)
        let future = Self.divide(variable * Cents(days - elapsed), by: Cents(elapsed))
        return total + future
    }
    func value(_ id: String) -> Cents { Self.net(entries.filter { $0.category == id }) }
    var categories: [Breakdown] {
        let groups = Dictionary(grouping: entries.filter { $0.kind != .income }) { $0.category ?? "" }
        return groups.map { pair in
            Breakdown(id: pair.key, name: prefs.group(pair.key)?.name ?? "Uncategorised", value: Self.net(pair.value))
        }.sorted { $0.value > $1.value }
    }
    var merchants: [Breakdown] {
        let groups = Dictionary(grouping: entries.filter { $0.kind != .income }) { Merchant.key($0.merchant) }
        return groups.map { pair in
            Breakdown(id: pair.key, name: pair.value.first?.title ?? "Unknown merchant", value: Self.net(pair.value))
        }.sorted { $0.value > $1.value }
    }

    func points(_ period: Period, book: Book, now: Date = Date()) -> [Point] {
        if period == .month {
            return (-5...0).map { offset in
                let date = AU.add(.month, offset, month)
                return Point(id: date, cents: Report(book, month: date, now: now).total)
            }
        }
        var cursor = month
        var result: [Point] = []
        while cursor < end {
            let next: Date
            if period == .week {
                let monday = AU.calendar.dateInterval(of: .weekOfYear, for: cursor)!.end
                next = min(monday, end)
            } else { next = AU.add(.day, 1, cursor) }
            let amount = Self.net(entries.filter { $0.date >= cursor && $0.date < next })
            result.append(Point(id: cursor, cents: amount))
            cursor = next
        }
        return result
    }
}
