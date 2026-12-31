import SwiftUI
import SwiftData

@main struct LedgerApp: App {
    @StateObject private var store: Store
    @Environment(\.scenePhase) private var phase

    @MainActor init() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("-isolatedUITest") {
            _store = StateObject(wrappedValue: Store(configuration: ModelConfiguration(isStoredInMemoryOnly: true)))
            return
        }
        #endif
        _store = StateObject(wrappedValue: Store.shared)
    }

    var body: some Scene {
        WindowGroup {
            Group {
                if store.ready { RootView() }
                else {
                    ContentUnavailableView {
                        Label("Ledger is unavailable", systemImage: "lock.doc")
                    } description: {
                        Text("Unlock your iPhone and check free storage. Your ledger has not been reset.")
                    } actions: { Button("Try again") { store.load() } }
                }
            }
            .environmentObject(store)
            .environment(\.timeZone, AU.calendar.timeZone)
            .environment(\.calendar, AU.calendar)
            .environment(\.locale, Locale(identifier: "en_AU"))
            .preferredColorScheme(store.book.prefs.appearance == "Dark" ? .dark :
                                    (store.book.prefs.appearance == "Light" ? .light : nil))
            .privacySensitive()
            .overlay {
                if phase != .active && store.book.prefs.cover {
                    Color.paper.ignoresSafeArea().overlay(Image(systemName: "book.closed").font(.largeTitle))
                        .accessibilityLabel("Ledger hidden")
                }
            }
        }
    }
}

struct RootView: View {
    @EnvironmentObject private var store: Store
    @State private var selected = 0
    var body: some View {
        TabView(selection: $selected) {
            NavigationStack { Home(tab: $selected) }
                .tabItem { Label("Home", systemImage: "house") }.tag(0)
            NavigationStack { Transactions() }
                .tabItem { Label("Transactions", systemImage: "list.bullet.rectangle") }.tag(1)
            NavigationStack { Insights() }
                .tabItem { Label("Insights", systemImage: "chart.bar") }.tag(2)
            NavigationStack { SettingsView() }
                .tabItem { Label("Settings", systemImage: "gearshape") }.tag(3)
        }
        .tint(.sage)
        .sensoryFeedback(.selection, trigger: selected)
        .alert("Ledger", isPresented: Binding(get: { store.message != nil }, set: { if !$0 { store.message = nil } })) {
            Button("OK") { store.message = nil }
        } message: { Text(store.message ?? "") }
    }
}
