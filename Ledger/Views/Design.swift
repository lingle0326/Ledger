import SwiftUI

extension Color {
    static let paper = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.074, green: 0.092, blue: 0.085, alpha: 1)
        : UIColor(red: 0.978, green: 0.972, blue: 0.951, alpha: 1)
    })
    static let sage = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 0.62, green: 0.81, blue: 0.68, alpha: 1)
        : UIColor(red: 0.20, green: 0.38, blue: 0.30, alpha: 1)
    })
    static let clay = Color(uiColor: UIColor { trait in
        trait.userInterfaceStyle == .dark ? UIColor(red: 1, green: 0.70, blue: 0.55, alpha: 1)
        : UIColor(red: 0.62, green: 0.27, blue: 0.16, alpha: 1)
    })
}

struct Amount: View {
    @EnvironmentObject private var store: Store
    let cents: Cents
    init(_ cents: Cents) { self.cents = cents }
    var body: some View {
        Text(store.book.prefs.mask ? "••••" : Money.display(cents))
            .monospacedDigit().lineLimit(1).minimumScaleFactor(0.58)
            .contentTransition(.numericText())
    }
}

struct MonthControl: View {
    @Binding var month: Date
    var body: some View {
        HStack {
            Button { month = AU.add(.month, -1, month) } label: {
                Image(systemName: "chevron.left").frame(width: 44, height: 44)
            }.accessibilityLabel("Previous month").disabled(month <= AU.month(Date(timeIntervalSince1970: 0)))
            Spacer()
            Menu {
                Button("This month") { month = AU.month(Date()) }
                ForEach(0..<12, id: \.self) { offset in
                    let date = AU.add(.month, -offset, AU.month(Date()))
                    Button(AU.format(date)) { month = date }
                }
            } label: { Text(AU.format(month, "MMMM yyyy")).font(.headline) }
            Spacer()
            Button { month = AU.add(.month, 1, month) } label: {
                Image(systemName: "chevron.right").frame(width: 44, height: 44)
            }.accessibilityLabel("Next month").disabled(month >= AU.month(Date()))
        }.buttonStyle(.borderless)
    }
}

struct BudgetBar: View {
    @EnvironmentObject private var store: Store
    var name: String
    var spent: Cents
    var limit: Cents
    var body: some View {
        let over = spent > limit
        let ratio = max(0, Double(spent) / Double(max(1, limit)))
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text(name).font(.subheadline.weight(.medium))
                Spacer()
                Amount(abs(limit - spent)).font(.headline)
                Text(over ? "over" : "left").font(.subheadline)
            }.foregroundStyle(over ? Color.clay : Color.primary)
            ProgressView(value: min(1, ratio)).tint(over ? Color.clay : Color.sage)
            if !store.book.prefs.mask {
                HStack {
                    Text("\(Money.display(spent)) of \(Money.display(limit))")
                    Spacer()
                    Text(ratio, format: .percent.precision(.fractionLength(0)))
                }.font(.caption).foregroundStyle(.secondary)
            }
        }.padding(.vertical, 4)
    }
}

struct EntryLine: View {
    @EnvironmentObject private var store: Store
    @Environment(\.dynamicTypeSize) private var type
    var entry: Entry
    var body: some View {
        let group = store.book.prefs.group(entry.category)
        let layout = type.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout(spacing: 12))
        layout {
            Image(systemName: entry.review ? "square.on.square" : (group?.symbol ?? "questionmark"))
                .foregroundStyle(entry.review ? Color.clay : Color.sage)
                .frame(width: 36, height: 36).background(Color.sage.opacity(0.09), in: Circle())
            VStack(alignment: .leading, spacing: 4) {
                Text(entry.title).font(.body.weight(.medium)).lineLimit(2)
                Text([group?.name ?? "Uncategorised", entry.method.rawValue].joined(separator: " · "))
                    .font(.caption).foregroundStyle(.secondary)
                if entry.review { Text("Possible duplicate · excluded").font(.caption).foregroundStyle(Color.clay) }
            }
            Spacer(minLength: 0)
            VStack(alignment: type.isAccessibilitySize ? .leading : .trailing, spacing: 4) {
                Amount(entry.kind == .expense ? -entry.cents : entry.cents)
                    .font(.body.weight(.medium)).foregroundStyle(entry.kind == .expense ? Color.primary : Color.sage)
                Text(entry.kind == .expense ? entry.origin.rawValue : entry.kind.rawValue + " · " + entry.origin.rawValue)
                    .font(.caption2).foregroundStyle(.secondary)
            }
        }.padding(.vertical, 5).contentShape(Rectangle()).accessibilityElement(children: .combine)
    }
}

struct Distribution: View {
    let items: [Breakdown]
    var body: some View {
        let base = items.reduce(Cents(0)) { $0 + max(0, $1.value) }
        VStack(alignment: .leading, spacing: 15) {
            ForEach(items) { part in
                let ratio = Double(max(0, part.value)) / Double(max(1, base))
                VStack(spacing: 6) {
                    HStack {
                        Text(part.name)
                        Spacer()
                        if part.value > 0 { Text(ratio, format: .percent.precision(.fractionLength(0))).foregroundStyle(.secondary) }
                        Amount(part.value)
                    }.font(.subheadline)
                    ProgressView(value: ratio).tint(.sage).accessibilityHidden(true)
                }
            }
        }
    }
}

extension View {
    func ledgerList() -> some View { scrollContentBackground(.hidden).background(Color.paper) }
}
