import PatchDomain
import SwiftData
import SwiftUI

@main
struct Take5InspectorApp: App {
    @State private var model = AppModel(inMemory: ProcessInfo.processInfo.arguments.contains("-uiTesting"))

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .modelContainer(model.library.container)
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model
    @State private var importing = false

    var body: some View {
        @Bindable var model = model
        Group {
            if model.hasChosenStart {
                TabView(selection: $model.tab) {
                    Tab("Patch", systemImage: "slider.horizontal.3", value: AppTab.patch) { CurrentPatchView() }
                    Tab("Library", systemImage: "books.vertical", value: AppTab.library) { LibraryView() }
                    Tab("MIDI", systemImage: "cable.connector", value: AppTab.midi) { MIDIView() }
                    Tab("Settings", systemImage: "gearshape", value: AppTab.settings) { SettingsView() }
                }
                .tabViewStyle(.sidebarAdaptable)
            } else {
                WelcomeView(importing: $importing)
            }
        }
        .fileImporter(isPresented: $importing, allowedContentTypes: [.sysex, .data], allowsMultipleSelection: true) { result in
            if case .success(let urls) = result { model.importFiles(urls) }
        }
        .alert("Take 5 Inspector", isPresented: Binding(get: { model.message != nil }, set: { if !$0 { model.message = nil } })) {
            Button("OK") { model.message = nil }
        } message: {
            Text(model.message ?? "")
        }
    }
}

struct WelcomeView: View {
    @Environment(AppModel.self) private var model
    @Binding var importing: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Spacer()
            Text("Take 5 Inspector").font(.largeTitle.bold())
            Text("Read, understand and export Sequential Take 5 patches. Nothing is ever written to the synthesizer.")
                .foregroundStyle(.secondary)
            Spacer()
            Button {
                Task { await model.startDemo() }
            } label: {
                Label("Explore Demo", systemImage: "play.circle").frame(maxWidth: .infinity, minHeight: 32)
            }
            .buttonStyle(.borderedProminent)
            .accessibilityIdentifier("exploreDemo")
            Button {
                Task { await model.startHardware() }
            } label: {
                Label("Connect Take 5", systemImage: "cable.connector").frame(maxWidth: .infinity, minHeight: 32)
            }
            .buttonStyle(.bordered)
            Button {
                importing = true
            } label: {
                Label("Import SysEx File", systemImage: "square.and.arrow.down").frame(maxWidth: .infinity, minHeight: 32)
            }
            .buttonStyle(.bordered)
            Text("Demo uses a simulated Take 5 with original synthetic patches.")
                .font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity)
        }
        .padding(24)
        .frame(maxWidth: 520)
    }
}
