import SwiftUI

struct EditorPrivacy: ViewModifier {
    @Environment(\.scenePhase) private var phase
    @EnvironmentObject private var store: Store

    func body(content: Content) -> some View {
        content.overlay {
            if store.book.prefs.cover && phase != .active {
                Color.paper.ignoresSafeArea().overlay(Image(systemName: "book.closed").font(.largeTitle))
            }
        }
    }
}
