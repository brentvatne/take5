import PatchDomain
import SwiftData
import SwiftUI
import Take5Core

struct LibraryView: View {
    enum Sort: String, CaseIterable { case newest = "Newest", name = "Name", address = "Address" }

    @Environment(AppModel.self) private var model
    @Query(sort: \StoredPatch.createdAt, order: .reverse) private var patches: [StoredPatch]
    @State private var query = ""
    @State private var sort: Sort = .newest
    @State private var favoritesOnly = false
    @State private var importing = false
    /// Snapshots picked for comparison, in the order tapped.
    @State private var selection: [UUID] = []
    @State private var comparing = false

    private var visible: [StoredPatch] {
        var list = patches.filter { p in
            (!favoritesOnly || p.favorite) && (query.isEmpty || p.title.localizedCaseInsensitiveContains(query)
                || p.tags.contains { $0.localizedCaseInsensitiveContains(query) } || p.notes.localizedCaseInsensitiveContains(query)
                || (p.sourceFile?.localizedCaseInsensitiveContains(query) ?? false))
        }
        switch sort {
        case .newest: break
        case .name: list.sort { $0.title.localizedCaseInsensitiveCompare($1.title) == .orderedAscending }
        case .address: list.sort { $0.address < $1.address }
        }
        return list
    }

    var body: some View {
        NavigationStack {
            List {
                if comparing {
                    Section {
                        let chosen = selection.compactMap { id in patches.first { $0.id == id } }
                        if chosen.count == 2 {
                            NavigationLink("Compare 2 snapshots") { CompareView(a: chosen[0], b: chosen[1]) }
                                .accessibilityIdentifier("compareSelected")
                        } else {
                            Text("Select two snapshots").foregroundStyle(.secondary)
                        }
                    }
                }
                ForEach(visible, id: \.id) { p in
                    Group {
                        if comparing {
                            Button {
                                if let i = selection.firstIndex(of: p.id) { selection.remove(at: i) } else { selection = Array((selection + [p.id]).suffix(2)) }
                            } label: {
                                HStack {
                                    Image(systemName: selection.contains(p.id) ? "checkmark.circle.fill" : "circle")
                                        .foregroundStyle(selection.contains(p.id) ? Theme.accent : .secondary)
                                    LibraryRow(patch: p)
                                }
                            }
                            .buttonStyle(.plain)
                            .accessibilityAddTraits(selection.contains(p.id) ? .isSelected : [])
                        } else {
                            NavigationLink(value: p.id) { LibraryRow(patch: p) }
                        }
                    }
                        .swipeActions(edge: .leading) {
                            Button { p.favorite.toggle() } label: { Label("Favorite", systemImage: p.favorite ? "star.slash" : "star") }.tint(.yellow)
                        }
                        .swipeActions {
                            Button(role: .destructive) { try? model.library.delete(p) } label: { Label("Delete", systemImage: "trash") }
                        }
                }
            }
            .overlay {
                if patches.isEmpty {
                    ContentUnavailableView("No snapshots", systemImage: "books.vertical", description: Text("Save a captured patch or import a .syx file."))
                }
            }
            .searchable(text: $query, prompt: "Name, tag, note or file")
            .navigationTitle("Library")
            .navigationDestination(for: UUID.self) { id in
                if let p = patches.first(where: { $0.id == id }) { StoredPatchView(stored: p) }
            }
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(comparing ? "Done" : "Compare") {
                        comparing.toggle()
                        selection.removeAll()
                    }
                }
                ToolbarItemGroup(placement: .primaryAction) {
                    Menu {
                        Picker("Sort", selection: $sort) { ForEach(Sort.allCases, id: \.self) { Text($0.rawValue) } }
                        Toggle("Favorites only", isOn: $favoritesOnly)
                    } label: {
                        Label("Sort and filter", systemImage: "line.3.horizontal.decrease.circle")
                    }
                    Button { importing = true } label: { Label("Import", systemImage: "square.and.arrow.down") }
                        .accessibilityIdentifier("importButton")
                }
            }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.sysex, .data], allowsMultipleSelection: true) { result in
                if case .success(let urls) = result { model.importFiles(urls) }
            }
        }
    }
}

struct LibraryRow: View {
    let patch: StoredPatch

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 4) {
                    Text(patch.title).font(.body.weight(.medium))
                    if patch.favorite { Image(systemName: "star.fill").font(.caption2).foregroundStyle(.yellow) }
                }
                HStack(spacing: 6) {
                    Text(patch.address).mono()
                    Text(originLabel)
                    if !patch.tags.isEmpty { Text(patch.tags.map { "#\($0)" }.joined(separator: " ")) }
                }
                .font(.caption).foregroundStyle(.secondary).lineLimit(1)
            }
            Spacer()
            Text(patch.createdAt, format: .dateTime.month(.abbreviated).day()).font(.caption).foregroundStyle(.secondary)
        }
    }

    private var originLabel: String {
        switch patch.origin {
        case .hardwareEditBuffer, .hardwareStoredProgram: "Take 5"
        case .simulatedEditBuffer: "Simulated"
        case .importedFile: patch.sourceFile ?? "Imported"
        case .inferredLiveState: "Inferred"
        }
    }
}

struct StoredPatchView: View {
    @Environment(AppModel.self) private var model
    @Bindable var stored: StoredPatch
    @State private var tagText = ""

    var body: some View {
        Group {
            if let captured = stored.captured(schema: model.session.schema) {
                VStack(spacing: 0) {
                    Form {
                        TextField("Display name", text: Binding(get: { stored.displayName ?? "" }, set: { stored.displayName = $0.isEmpty ? nil : $0 }), prompt: Text(stored.decodedName))
                        TextField("Tags, comma separated", text: $tagText)
                            .onSubmit { stored.tags = tagText.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }
                        TextField("Notes", text: $stored.notes, axis: .vertical).lineLimit(1...4)
                        Toggle("Favorite", isOn: $stored.favorite)
                        Button("Open in Patch tab") { model.open(stored) }
                    }
                    .frame(maxHeight: 280)
                    PatchInspector(captured: captured)
                }
                .toolbar { ExportMenu(captured: captured, displayName: stored.displayName) }
            } else {
                ContentUnavailableView("Cannot decode", systemImage: "exclamationmark.triangle", description: Text("The stored SysEx is not a Take 5 program."))
            }
        }
        .navigationTitle(stored.title)
        .onAppear { tagText = stored.tags.joined(separator: ", ") }
        .onDisappear { stored.tags = tagText.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }
    }
}
