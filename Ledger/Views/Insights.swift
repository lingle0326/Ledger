import SwiftUI
import Charts

struct Insights: View {
    @EnvironmentObject private var store: Store
    @State private var period = Period.day
    @State private var month = AU.month(Date())
    var body: some View {
        let r = Report(store.book, month: month)
        List {
            MonthControl(month: $month)
            Section {
                Picker("Interval", selection: $period) {
                    ForEach(Period.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }.pickerStyle(.segmented)
                if store.book.prefs.mask {
                    Label("Amounts are hidden", systemImage: "eye.slash")
                } else if r.entries.isEmpty && period != .month {
                    ContentUnavailableView("No activity", systemImage: "chart.bar")
                } else {
                    trend(r.points(period, book: store.book))
                }
                LabeledContent("Net spending") { Amount(r.total) }
                LabeledContent("Fixed") { Amount(r.fixed) }
                LabeledContent("Everyday") { Amount(r.daily) }
                LabeledContent("Everyday per day") { Amount(r.average) }
                if let forecast = r.forecast { LabeledContent("Month estimate") { Amount(forecast) } }
            } header: { Text("Spending") } footer: {
                Text("Estimate includes fixed costs paid so far and projects everyday spending over the remaining days. Weeks start on Monday and stop at month boundaries.")
            }
            Section("Change") {
                if let change = r.comparison {
                    Text(month == AU.month(Date()) ? "Same days last month" : "Previous full month").font(.caption).foregroundStyle(.secondary)
                    LabeledContent("Previous period") { Amount(r.previous) }
                    LabeledContent(change > 0 ? "Spent more" : (change < 0 ? "Spent less" : "No change")) { Amount(abs(change)) }
                    if let mover = biggestChange(r) {
                        LabeledContent(mover.name + (mover.value > 0 ? " ↑" : " ↓")) { Amount(abs(mover.value)) }
                    }
                } else { Text("No comparison data yet").foregroundStyle(.secondary) }
            }
            if !r.categories.isEmpty {
                Section {
                    Distribution(items: r.categories).padding(.vertical, 8)
                } header: { Text("Categories") } footer: {
                    Text("Shares use positive net amounts. Refunds reduce spending on the day received.")
                }
                Section("Top merchants") {
                    ForEach(r.merchants.filter { $0.value > 0 }.prefix(5)) { item in
                        LabeledContent(item.name) { Amount(item.value) }
                    }
                }
            }
            Section("Budget") {
                if let total = r.plan.total { BudgetBar(name: "Monthly", spent: r.total, limit: total) }
                if let fixed = r.plan.fixed { BudgetBar(name: "Fixed", spent: r.fixed, limit: fixed) }
                if let daily = r.plan.daily { BudgetBar(name: "Everyday", spent: r.daily, limit: daily) }
                ForEach(r.plan.limits.keys.sorted(), id: \.self) { id in
                    if let limit = r.plan.limits[id] {
                        BudgetBar(name: r.prefs.group(id)?.name ?? "Category", spent: r.value(id), limit: limit)
                    }
                }
                NavigationLink("Edit budget") { BudgetEditor(month: month) }
            }
        }.ledgerList().navigationTitle("Insights")
    }

    private func trend(_ points: [Point]) -> some View {
        Chart(points) { p in
            BarMark(x: .value("Date", p.id, unit: period == .month ? .month : .day, calendar: AU.calendar),
                    y: .value("AUD", Double(p.cents) / 100))
                .foregroundStyle(p.cents < 0 ? Color.clay : Color.sage)
                .cornerRadius(3)
                .accessibilityLabel(AU.format(p.id, period == .month ? "MMM yyyy" : "d MMM"))
                .accessibilityValue(Money.display(p.cents))
        }
        .chartXAxis {
            AxisMarks(values: .automatic(desiredCount: 5)) { tick in
                if let date = tick.as(Date.self) {
                    AxisValueLabel { Text(AU.format(date, period == .month ? "MMM" : "d MMM")) }
                }
            }
        }
        .frame(height: 190).padding(.vertical, 10)
    }

    private func biggestChange(_ r: Report) -> Breakdown? {
        let ids = Set((r.prior + r.entries).filter { $0.kind != .income }.map { $0.category ?? "" })
        return ids.map { id -> Breakdown in
            let old = Report.net(r.prior.filter { ($0.category ?? "") == id })
            let new = Report.net(r.entries.filter { ($0.category ?? "") == id })
            return Breakdown(id: id, name: r.prefs.group(id)?.name ?? "Uncategorised", value: new - old)
        }.filter { $0.value != 0 }.max { abs($0.value) < abs($1.value) }
    }
}
