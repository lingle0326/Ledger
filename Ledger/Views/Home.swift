import SwiftUI

struct Home: View {
    @EnvironmentObject private var store: Store
    @Binding var tab: Int
    @State private var add = false
    @State private var edit: Entry?
    @ScaledMetric(relativeTo: .largeTitle) private var size = 48

    var body: some View {
        TimelineView(.everyMinute) { _ in
            // The scheduled minute may precede an expense that just triggered this render.
            let now = Date()
            let report = Report(store.book, month: now, now: now)
            ScrollView {
                VStack(alignment: .leading, spacing: 24) {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(AU.format(now, "MMMM yyyy") + "  /  AUD").font(.subheadline).foregroundStyle(.secondary)
                        Amount(report.total).font(.system(size: size, weight: .medium, design: .rounded))
                            .accessibilityLabel("Net spending this month").accessibilityValue(store.book.prefs.mask ? "Hidden" : Money.display(report.total)).accessibilityIdentifier("homeTotal")
                        if let delta = report.comparison {
                            HStack(spacing: 4) {
                                Image(systemName: delta > 0 ? "arrow.up.right" : (delta < 0 ? "arrow.down.right" : "equal"))
                                Amount(abs(delta))
                                Text("vs last month to date")
                            }.font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                    if let limit = report.plan.total {
                        BudgetBar(name: "Monthly budget", spent: report.total, limit: limit)
                    } else {
                        NavigationLink { BudgetEditor(month: report.month) } label: {
                            Label("Set a monthly budget", systemImage: "target")
                        }
                    }
                    Divider()
                    Grid(alignment: .leading, horizontalSpacing: 24, verticalSpacing: 18) {
                        GridRow { metric("Everyday", report.daily); metric("Fixed", report.fixed) }
                        GridRow { metric("Daily average", report.average); metric("Month estimate", report.forecast) }
                    }
                    if store.book.entries.contains(where: { $0.review }) {
                        Button { tab = 1 } label: { Label("Review possible duplicates", systemImage: "square.on.square") }
                    }
                    if !report.categories.isEmpty {
                        Divider()
                        Text("Spending by category").font(.headline)
                        Distribution(items: Array(report.categories.prefix(5)))
                    }
                    Divider()
                    HStack {
                        Text("Recent activity").font(.headline)
                        Spacer()
                        Button("See all") { tab = 1 }.font(.subheadline)
                    }
                    if store.book.entries.isEmpty {
                        VStack(alignment: .leading, spacing: 12) {
                            Text("Your first payment will appear here.").foregroundStyle(.secondary)
                            NavigationLink { AutomationView() } label: {
                                Label("Set up Apple Pay logging", systemImage: "wave.3.right")
                            }
                        }
                    } else {
                        ForEach(store.book.entries.prefix(5)) { row in
                            Button { edit = row } label: { EntryLine(entry: row) }.buttonStyle(.plain)
                        }
                    }
                }.padding(.horizontal, 22).padding(.vertical, 16)
            }
            .background(Color.paper)
        }
        .navigationTitle("Ledger")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button { add = true } label: { Label("Add transaction", systemImage: "plus.circle.fill") }
                    .accessibilityIdentifier("newTransaction")
            }
        }
        .sheet(isPresented: $add) { EntryEditor() }
        .sheet(item: $edit) { EntryEditor(entry: $0) }
    }

    private func metric(_ title: String, _ cents: Cents?) -> some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(title).font(.caption).foregroundStyle(.secondary)
            if let cents { Amount(cents).font(.title3.weight(.medium)) }
            else { Text("—") }
        }.frame(maxWidth: .infinity, alignment: .leading)
    }
}
