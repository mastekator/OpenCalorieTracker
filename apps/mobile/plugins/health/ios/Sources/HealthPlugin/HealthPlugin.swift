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
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readProfile", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "readActiveEnergy", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "writeMeal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "deleteMeal", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listMeals", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openSettings", returnType: CAPPluginReturnPromise),
    ]

    private let store = HKHealthStore()
    private let food = HKCorrelationType(.food)
    private let nutrients: [(key: String, type: HKQuantityType, unit: HKUnit)] = [
        ("kcal", HKQuantityType(.dietaryEnergyConsumed), .kilocalorie()),
        ("proteinG", HKQuantityType(.dietaryProtein), .gram()),
        ("fatG", HKQuantityType(.dietaryFatTotal), .gram()),
        ("carbsG", HKQuantityType(.dietaryCarbohydrates), .gram()),
    ]
    private let profileTypes: Set<HKObjectType> = [
        HKQuantityType(.bodyMass), HKQuantityType(.height),
        HKCharacteristicType(.dateOfBirth), HKCharacteristicType(.biologicalSex),
    ]

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve(["available": HKHealthStore.isHealthDataAvailable()])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        let types = Set(call.getArray("types", String.self) ?? [])
        var share = Set<HKSampleType>()
        var read = Set<HKObjectType>()
        if types.contains("meals") {
            // Read too: the app finds its own entries again (listMeals).
            for n in nutrients { share.insert(n.type); read.insert(n.type) }
        }
        if types.contains("profile") { read.formUnion(profileTypes) }
        if types.contains("activeEnergy") { read.insert(HKQuantityType(.activeEnergyBurned)) }
        store.requestAuthorization(toShare: share, read: read) { _, error in
            if let error { return call.reject(error.localizedDescription) }
            let meals = self.nutrients.allSatisfy { self.store.authorizationStatus(for: $0.type) == .sharingAuthorized }
            call.resolve(["meals": meals])
        }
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
        guard let from = date(call, "from"), let to = date(call, "to") else { return call.reject("from and to are required") }
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: from)
        let query = HKStatisticsCollectionQuery(
            quantityType: HKQuantityType(.activeEnergyBurned),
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
                    days.append(["date": day.string(from: stats.startDate), "kcal": sum.doubleValue(for: .kilocalorie())])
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
            let objects: Set<HKSample> = Set(self.nutrients.map { n in
                HKQuantitySample(
                    type: n.type, quantity: HKQuantity(unit: n.unit, doubleValue: max(0, call.getDouble(n.key) ?? 0)),
                    start: eaten, end: eaten,
                    metadata: [HKMetadataKeySyncIdentifier: "\(id):\(n.key)", HKMetadataKeySyncVersion: version])
            })
            let meal = HKCorrelation(type: self.food, start: eaten, end: eaten, objects: objects,
                                     metadata: [HKMetadataKeySyncIdentifier: id, HKMetadataKeySyncVersion: version])
            self.store.save(meal) { _, error in
                if let error { return call.reject(error.localizedDescription) }
                call.resolve()
            }
        }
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
        guard let raw = call.getString(key) else { return nil }
        let iso = ISO8601DateFormatter()
        iso.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return iso.date(from: raw) ?? ISO8601DateFormatter().date(from: raw)
    }
}
