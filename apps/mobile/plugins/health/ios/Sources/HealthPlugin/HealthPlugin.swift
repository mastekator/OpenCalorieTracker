import Capacitor
import Foundation
import HealthKit
import UIKit

/// HealthKit for «Health» (ADR-0048 §6). A meal is one `food` correlation whose sync identifier is the
/// meal's clientId: a save with a higher version replaces it, so no local id map is kept.
@objc(HealthPlugin)
public class HealthPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "HealthPlugin"
    public let jsName = "Health"
    public let pluginMethods: [CAPPluginMethod] = {
        var methods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "checkAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readProfile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readActiveEnergy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeMeal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteMeal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listMeals", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSamples", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeSamples", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteSamples", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readSteps", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "observeWeighings", returnType: CAPPluginReturnPromise),
        ]
        #if DEBUG
        // Absent from a release build: the bridge answers «not implemented».
        let debug: [CAPPluginMethod] = [
            CAPPluginMethod(name: "seedTestSamples", returnType: CAPPluginReturnPromise),
            CAPPluginMethod(name: "clearTestSamples", returnType: CAPPluginReturnPromise),
        ]
        methods += debug
        #endif
        return methods
    }()

    private let store = HKHealthStore()
    private let food = HKCorrelationType(.food)
    private let nutrients: [(key: String, type: HKQuantityType, unit: HKUnit)] = [
        ("kcal", HKQuantityType(.dietaryEnergyConsumed), .kilocalorie()),
        ("proteinG", HKQuantityType(.dietaryProtein), .gram()),
        ("fatG", HKQuantityType(.dietaryFatTotal), .gram()),
        ("carbsG", HKQuantityType(.dietaryCarbohydrates), .gram()),
    ]
    /// ADR-0068 §2: the meal's micros (shared MICRO_KEYS), written only when sent and allowed.
    private let micros: [(key: String, type: HKQuantityType, unit: HKUnit)] = [
        ("fiberG", HKQuantityType(.dietaryFiber), .gram()),
        ("sodiumMg", HKQuantityType(.dietarySodium), .gramUnit(with: .milli)),
        ("potassiumMg", HKQuantityType(.dietaryPotassium), .gramUnit(with: .milli)),
        ("calciumMg", HKQuantityType(.dietaryCalcium), .gramUnit(with: .milli)),
        ("ironMg", HKQuantityType(.dietaryIron), .gramUnit(with: .milli)),
        ("magnesiumMg", HKQuantityType(.dietaryMagnesium), .gramUnit(with: .milli)),
        ("vitCMg", HKQuantityType(.dietaryVitaminC), .gramUnit(with: .milli)),
        ("vitDMcg", HKQuantityType(.dietaryVitaminD), .gramUnit(with: .micro)),
    ]
    /// ADR-0066 §3: the plugin speaks kg, %, cm and ml; HealthKit keeps body fat as a fraction.
    private let samples: [String: (type: HKQuantityType, unit: HKUnit, scale: Double)] = [
        "weight": (HKQuantityType(.bodyMass), .gramUnit(with: .kilo), 1),
        "bodyFat": (HKQuantityType(.bodyFatPercentage), .percent(), 100),
        "height": (HKQuantityType(.height), .meterUnit(with: .centi), 1),
        "water": (HKQuantityType(.dietaryWater), .literUnit(with: .milli), 1),
    ]
    private let profileTypes: Set<HKObjectType> = [
        HKQuantityType(.bodyMass), HKQuantityType(.height),
        HKCharacteristicType(.dateOfBirth), HKCharacteristicType(.biologicalSex),
    ]

    /// ADR-0066 §5: the weight observer, kept on across launches while «Weigh-ins» is on.
    private var observer: HKObserverQuery?
    private let observingKey = "oct.healthObserveWeighings"

    override public func load() {
        // A background launch by HealthKit delivers the change to the query registered here.
        if UserDefaults.standard.bool(forKey: observingKey) { observe(true) }
    }

    @objc func observeWeighings(_ call: CAPPluginCall) {
        let on = call.getBool("on") ?? false
        UserDefaults.standard.set(on, forKey: observingKey)
        DispatchQueue.main.async {
            self.observe(on)
            call.resolve()
        }
    }

    private func observe(_ on: Bool) {
        let weight = samples["weight"]!.type
        guard on != (observer != nil) else { return }
        guard on else {
            store.stop(observer!)
            observer = nil
            store.disableBackgroundDelivery(for: weight) { _, _ in }
            return
        }
        let query = HKObserverQuery(sampleType: weight, predicate: nil) { [weak self] _, completion, error in
            // Always: without it HealthKit wakes the app less and less often.
            defer { completion() }
            if error == nil { self?.notifyListeners("weighingsChanged", data: [:]) }
        }
        store.execute(query)
        observer = query
        store.enableBackgroundDelivery(for: weight, frequency: .immediate) { _, _ in }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        let types = Set(call.getArray("types", String.self) ?? [])
        var share = Set<HKSampleType>()
        var read = Set<HKObjectType>()
        if types.contains("meals") {
            // Read too: the app finds its own entries again (listMeals).
            for n in nutrients + micros { share.insert(n.type); read.insert(n.type) }
        }
        if types.contains("profile") { read.formUnion(profileTypes) }
        if types.contains("activeEnergy") { read.insert(HKQuantityType(.activeEnergyBurned)) }
        let weighings = [samples["weight"]!.type, samples["bodyFat"]!.type]
        if types.contains("weighings") { share.formUnion(weighings); read.formUnion(weighings) }
        if types.contains("water") { share.insert(samples["water"]!.type); read.insert(samples["water"]!.type) }
        if types.contains("height") { share.insert(samples["height"]!.type) }
        if types.contains("steps") {
            read.insert(HKQuantityType(.stepCount))
            #if DEBUG
            share.insert(HKQuantityType(.stepCount)) // seedTestSamples writes steps
            #endif
        }
        store.requestAuthorization(toShare: share, read: read) { _, error in
            if let error { return call.reject(error.localizedDescription) }
            self.resolveAllowed(call)
        }
    }

    /** What `requestAuthorization` answers, without the system sheet. */
    @objc func checkAuthorization(_ call: CAPPluginCall) {
        resolveAllowed(call)
    }

    private func resolveAllowed(_ call: CAPPluginCall) {
        let allowed = { (types: [HKQuantityType]) in types.allSatisfy { self.store.authorizationStatus(for: $0) == .sharingAuthorized } }
        call.resolve([
            "meals": allowed(nutrients.map(\.type)),
            "weighings": allowed([samples["weight"]!.type, samples["bodyFat"]!.type]),
            // Apple keeps reads private: reading may be allowed.
            "weighingsRead": true,
            // Unknown here, so an empty water read deletes nothing (OCT-1155).
            "waterRead": false,
            // Unknown here too, so an empty body fat read keeps the stored body fat (OCT-1159).
            "bodyFatRead": false,
            "water": allowed([samples["water"]!.type]),
            "height": allowed([samples["height"]!.type]),
        ])
    }

    @objc func readProfile(_ call: CAPPluginCall) {
        let group = DispatchGroup()
        var result: [String: Any] = [:]
        let lock = NSLock()
        for (key, type, unit) in [("weightKg", HKQuantityType(.bodyMass), HKUnit.gramUnit(with: .kilo)),
                                  ("heightCm", HKQuantityType(.height), HKUnit.meterUnit(with: .centi))] {
            group.enter()
            let latest = NSSortDescriptor(key: HKSampleSortIdentifierEndDate, ascending: false)
            store.execute(HKSampleQuery(sampleType: type, predicate: nil, limit: 1, sortDescriptors: [latest]) { _, samples, _ in
                if let s = samples?.first as? HKQuantitySample {
                    lock.lock(); result[key] = s.quantity.doubleValue(for: unit); lock.unlock()
                }
                group.leave()
            })
        }
        // Characteristics throw when not allowed or not set: absent then.
        if let birth = try? store.dateOfBirthComponents(), let y = birth.year, let m = birth.month, let d = birth.day {
            result["birthDate"] = String(format: "%04d-%02d-%02d", y, m, d)
        }
        switch (try? store.biologicalSex())?.biologicalSex {
        case .female: result["sex"] = "female"
        case .male: result["sex"] = "male"
        default: break
        }
        group.notify(queue: .main) { call.resolve(result) }
    }

    @objc func readActiveEnergy(_ call: CAPPluginCall) {
        dailySums(call, HKQuantityType(.activeEnergyBurned), .kilocalorie(), "kcal")
    }

    @objc func readSteps(_ call: CAPPluginCall) {
        dailySums(call, HKQuantityType(.stepCount), .count(), "steps")
    }

    /// Sums per local day, the system merging sources without double counting (AC-7.11).
    private func dailySums(_ call: CAPPluginCall, _ type: HKQuantityType, _ unit: HKUnit, _ key: String) {
        guard let from = date(call, "from"), let to = date(call, "to") else { return call.reject("from and to are required") }
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: from)
        let query = HKStatisticsCollectionQuery(
            quantityType: type,
            quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: to),
            options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
        query.initialResultsHandler = { _, collection, error in
            if let error { return call.reject(error.localizedDescription) }
            let day = DateFormatter()
            day.calendar = Calendar(identifier: .gregorian)
            day.locale = Locale(identifier: "en_US_POSIX")
            day.dateFormat = "yyyy-MM-dd"
            var days: [[String: Any]] = []
            collection?.enumerateStatistics(from: start, to: to) { stats, _ in
                if let sum = stats.sumQuantity() {
                    days.append(["date": day.string(from: stats.startDate), key: sum.doubleValue(for: unit)])
                }
            }
            call.resolve(["days": days])
        }
        store.execute(query)
    }

    @objc func writeMeal(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), let eaten = date(call, "date") else { return call.reject("id and date are required") }
        let version = call.getInt("version") ?? 0
        ownMeals(HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [id])) { found, error in
            if let error { return call.reject(error.localizedDescription) }
            // HealthKit refuses a save that is not newer: already there, nothing to do (no retry, no error).
            if found.contains(where: { self.version($0) >= version }) { return call.resolve() }
            let sent = call.getObject("micros") ?? [:]
            let values = self.nutrients.map { ($0, max(0, call.getDouble($0.key) ?? 0)) }
                + self.micros.compactMap { n in (sent[n.key] as? NSNumber).map { (n, max(0, $0.doubleValue)) } }
            let canShare = { (type: HKObjectType) in self.store.authorizationStatus(for: type) == .sharingAuthorized }
            // A type the user refused is skipped; the rest is still written.
            let allowed = values.filter { canShare($0.0.type) }
            if allowed.isEmpty { return call.resolve() }
            let objects: Set<HKSample> = Set(allowed.map { n, value in
                HKQuantitySample(
                    type: n.type, quantity: HKQuantity(unit: n.unit, doubleValue: value),
                    start: eaten, end: eaten,
                    metadata: [HKMetadataKeySyncIdentifier: "\(id):\(n.key)", HKMetadataKeySyncVersion: version])
            })
            // Old samples whose key is gone are not replaced by sync id: delete them first.
            let keep = Set(allowed.map { "\(id):\($0.0.key)" })
            let stale: [HKObject] = found.flatMap(\.objects).filter {
                !keep.contains($0.metadata?[HKMetadataKeySyncIdentifier] as? String ?? "") && canShare($0.sampleType)
            }
            self.deleteThenSave(stale, HKCorrelation(type: self.food, start: eaten, end: eaten, objects: objects,
                                                     metadata: [HKMetadataKeySyncIdentifier: id, HKMetadataKeySyncVersion: version]), call)
        }
    }

    /// A failed delete only leaves an extra sample; losing the new meal would be worse, so save anyway.
    private func deleteThenSave(_ stale: [HKObject], _ meal: HKCorrelation, _ call: CAPPluginCall) {
        let save = {
            self.store.save(meal) { _, error in
                if let error { return call.reject(error.localizedDescription) }
                call.resolve()
            }
        }
        if stale.isEmpty { return save() }
        store.delete(stale) { _, _ in save() }
    }

    @objc func deleteMeal(_ call: CAPPluginCall) {
        guard let id = call.getString("id") else { return call.reject("id is required") }
        ownMeals(HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: [id])) { found, error in
            if let error { return call.reject(error.localizedDescription) }
            // The correlation keeps its samples when deleted alone.
            let objects: [HKObject] = found.flatMap { [$0 as HKObject] + $0.objects.map { $0 as HKObject } }
            if objects.isEmpty { return call.resolve() }
            self.store.delete(objects) { _, error in
                if let error { return call.reject(error.localizedDescription) }
                call.resolve()
            }
        }
    }

    @objc func listMeals(_ call: CAPPluginCall) {
        guard let from = date(call, "from"), let to = date(call, "to") else { return call.reject("from and to are required") }
        ownMeals(HKQuery.predicateForSamples(withStart: from, end: to)) { found, error in
            if let error { return call.reject(error.localizedDescription) }
            call.resolve(["meals": found.compactMap { meal -> [String: Any]? in
                guard let id = meal.metadata?[HKMetadataKeySyncIdentifier] as? String else { return nil }
                return ["id": id, "version": self.version(meal)]
            }])
        }
    }

    @objc func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            if let url = URL(string: UIApplication.openSettingsURLString) { UIApplication.shared.open(url) }
            call.resolve()
        }
    }

    @objc func readSamples(_ call: CAPPluginCall) {
        guard let kind = sampleKind(call) else { return }
        guard let from = date(call, "from"), let to = date(call, "to") else { return call.reject("from and to are required") }
        let oldest = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let range = HKQuery.predicateForSamples(withStart: from, end: to)
        store.execute(HKSampleQuery(sampleType: kind.type, predicate: range, limit: HKObjectQueryNoLimit, sortDescriptors: [oldest]) { _, found, _ in
            // Not allowed to read looks the same as no data in HealthKit: an empty list, never an error.
            let iso = ISO8601DateFormatter()
            call.resolve(["samples": (found as? [HKQuantitySample] ?? []).compactMap { s -> [String: Any]? in
                // The app's own samples are skipped: no loop (ADR-0066 §2).
                if self.syncId(s)?.hasPrefix(Self.own) == true { return nil }
                return ["id": "hk:\(s.uuid.uuidString)", "time": iso.string(from: s.startDate),
                        "value": s.quantity.doubleValue(for: kind.unit) * kind.scale]
            }])
        })
    }

    @objc func writeSamples(_ call: CAPPluginCall) {
        guard let kind = sampleKind(call) else { return }
        var items: [(id: String, version: Int, time: Date, value: Double)] = []
        for item in call.getArray("items", JSObject.self) ?? [] {
            guard let id = item["id"] as? String, id.hasPrefix(Self.own),
                  let time = (item["time"] as? String).flatMap(parse), let value = (item["value"] as? NSNumber)?.doubleValue
            else { return call.reject("each item needs an oct: id, time and value") }
            items.append((id, (item["version"] as? NSNumber)?.intValue ?? 0, time, value))
        }
        own(kind.type, items.map(\.id)) { found, error in
            if let error { return call.reject(error.localizedDescription) }
            var saved: [String: Int] = [:]
            for s in found { if let id = self.syncId(s) { saved[id] = max(saved[id] ?? 0, self.version(s)) } }
            // HealthKit refuses a save that is not newer: those are already there, nothing to do.
            let newer = items.filter { item in saved[item.id].map { $0 < item.version } ?? true }
            self.save(newer.map { item in
                HKQuantitySample(type: kind.type, quantity: HKQuantity(unit: kind.unit, doubleValue: item.value / kind.scale),
                                 start: item.time, end: item.time,
                                 metadata: [HKMetadataKeySyncIdentifier: item.id, HKMetadataKeySyncVersion: item.version])
            }, call)
        }
    }

    @objc func deleteSamples(_ call: CAPPluginCall) {
        guard let kind = sampleKind(call) else { return }
        let ids = call.getArray("ids", String.self) ?? []
        // Another source's samples are never deleted, checked before the store.
        guard ids.allSatisfy({ $0.hasPrefix(Self.own) }) else { return call.reject(Self.notOwn) }
        own(kind.type, ids) { found, error in
            if let error { return call.reject(error.localizedDescription) }
            if found.isEmpty { return call.resolve() }
            self.store.delete(found) { _, error in
                if let error { return call.reject(error.localizedDescription) }
                call.resolve()
            }
        }
    }

    #if DEBUG
    @objc func seedTestSamples(_ call: CAPPluginCall) {
        let name = call.getString("type") ?? ""
        let steps: (type: HKQuantityType, unit: HKUnit, scale: Double) = (HKQuantityType(.stepCount), .count(), 1)
        guard let kind = name == "steps" ? steps : samples[name] else { return call.reject("unknown type") }
        save((call.getArray("items", JSObject.self) ?? []).compactMap { item in
            guard let time = (item["time"] as? String).flatMap(parse), let value = (item["value"] as? NSNumber)?.doubleValue else { return nil }
            return HKQuantitySample(type: kind.type, quantity: HKQuantity(unit: kind.unit, doubleValue: value / kind.scale),
                                    start: time, end: time,
                                    metadata: [HKMetadataKeySyncIdentifier: "\(Self.test)\(UUID().uuidString)", HKMetadataKeySyncVersion: 1])
        }, call)
    }

    @objc func clearTestSamples(_ call: CAPPluginCall) {
        let types = samples.values.map(\.type) + [HKQuantityType(.stepCount)]
        let group = DispatchGroup()
        var test: [HKObject] = []
        let lock = NSLock()
        for type in types {
            group.enter()
            own(type, nil) { found, _ in
                lock.lock(); test += found.filter { self.syncId($0)?.hasPrefix(Self.test) == true }; lock.unlock()
                group.leave()
            }
        }
        group.notify(queue: .main) {
            if test.isEmpty { return call.resolve() }
            self.store.delete(test) { _, error in
                if let error { return call.reject(error.localizedDescription) }
                call.resolve()
            }
        }
    }
    #endif

    private static let own = "oct:"
    private static let test = "e2e:"
    private static let notOwn = "only the app's own (oct:) samples can be deleted"

    private func sampleKind(_ call: CAPPluginCall) -> (type: HKQuantityType, unit: HKUnit, scale: Double)? {
        guard let kind = samples[call.getString("type") ?? ""] else {
            call.reject("type must be weight, bodyFat, height or water")
            return nil
        }
        return kind
    }

    /// This app's samples of a type with a sync id, all of them or only the given ids.
    private func own(_ type: HKQuantityType, _ ids: [String]?, _ done: @escaping ([HKSample], Error?) -> Void) {
        if ids?.isEmpty == true { return done([], nil) }
        let byId = ids.map { HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier, allowedValues: $0) }
            ?? HKQuery.predicateForObjects(withMetadataKey: HKMetadataKeySyncIdentifier)
        let mine = NSCompoundPredicate(andPredicateWithSubpredicates: [byId, HKQuery.predicateForObjects(from: .default())])
        store.execute(HKSampleQuery(sampleType: type, predicate: mine, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, found, error in
            done(found ?? [], error)
        })
    }

    private func save(_ objects: [HKObject], _ call: CAPPluginCall) {
        if objects.isEmpty { return call.resolve() }
        store.save(objects) { _, error in
            if let error { return call.reject(error.localizedDescription) }
            call.resolve()
        }
    }

    private func syncId(_ sample: HKSample) -> String? {
        sample.metadata?[HKMetadataKeySyncIdentifier] as? String
    }

    /// Food entries of this app only: other apps' meals in Health are never touched.
    private func ownMeals(_ predicate: NSPredicate, _ done: @escaping ([HKCorrelation], Error?) -> Void) {
        let own = NSCompoundPredicate(andPredicateWithSubpredicates: [predicate, HKQuery.predicateForObjects(from: .default())])
        store.execute(HKSampleQuery(sampleType: food, predicate: own, limit: HKObjectQueryNoLimit, sortDescriptors: nil) { _, samples, error in
            done(samples as? [HKCorrelation] ?? [], error)
        })
    }

    private func version(_ sample: HKSample) -> Int {
        (sample.metadata?[HKMetadataKeySyncVersion] as? NSNumber)?.intValue ?? 0
    }

    private func date(_ call: CAPPluginCall, _ key: String) -> Date? {
        call.getString(key).flatMap(parse)
    }

    private func parse(_ raw: String) -> Date? {
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
    }
}
