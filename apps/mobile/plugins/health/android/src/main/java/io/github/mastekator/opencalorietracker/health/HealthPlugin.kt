package io.github.mastekator.opencalorietracker.health

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.HeightRecord
import androidx.health.connect.client.records.NutritionRecord
import androidx.health.connect.client.records.WeightRecord
import androidx.health.connect.client.records.metadata.DataOrigin
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.health.connect.client.units.Energy
import androidx.health.connect.client.units.Mass
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import java.time.Instant
import java.time.LocalDateTime
import java.time.Period
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Health Connect for «Health» (ADR-0048 §6), the same interface as HealthKit on iOS. A meal is one
 * NutritionRecord with clientRecordId = the meal's clientId: Health Connect replaces it on a higher
 * clientRecordVersion and ignores the same or a lower one, so no local id map is kept.
 */
@CapacitorPlugin(name = "Health")
class HealthPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private val client by lazy { HealthConnectClient.getOrCreate(context) }
    private val mealsWrite = HealthPermission.getWritePermission(NutritionRecord::class)
    private val permissions = mapOf(
        // Read too: the app finds its own entries again (listMeals).
        "meals" to setOf(mealsWrite, HealthPermission.getReadPermission(NutritionRecord::class)),
        "profile" to setOf(
            HealthPermission.getReadPermission(WeightRecord::class),
            HealthPermission.getReadPermission(HeightRecord::class),
        ),
        "activeEnergy" to setOf(HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class)),
    )

    private fun sdkStatus() = HealthConnectClient.getSdkStatus(context, PROVIDER)

    /** Runs a Health Connect call; any failure rejects the call instead of crashing the app. */
    private fun run(call: PluginCall, block: suspend () -> Unit) {
        scope.launch {
            try {
                block()
            } catch (e: Exception) {
                call.reject(e.message ?: e.javaClass.simpleName)
            }
        }
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = sdkStatus()
        val result = JSObject().put("available", status == HealthConnectClient.SDK_AVAILABLE)
        if (status == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) result.put("installRequired", true)
        call.resolve(result)
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        if (sdkStatus() != HealthConnectClient.SDK_AVAILABLE) return call.reject("Health Connect is not available")
        val types = call.getArray("types")?.toList<String>() ?: emptyList()
        val wanted = types.flatMap { permissions[it] ?: emptySet() }.toSet()
        run(call) {
            if (client.permissionController.getGrantedPermissions().containsAll(wanted)) return@run resolveGranted(call)
            val intent = PermissionController.createRequestPermissionResultContract().createIntent(context, wanted)
            startActivityForResult(call, intent, "permissionsResult")
        }
    }

    @ActivityCallback
    private fun permissionsResult(call: PluginCall, @Suppress("UNUSED_PARAMETER") result: ActivityResult) {
        run(call) { resolveGranted(call) }
    }

    private suspend fun resolveGranted(call: PluginCall) {
        call.resolve(JSObject().put("meals", mealsWrite in client.permissionController.getGrantedPermissions()))
    }

    @PluginMethod
    fun readProfile(call: PluginCall) {
        run(call) {
            val granted = client.permissionController.getGrantedPermissions()
            val result = JSObject()
            // Health Connect keeps no birth date or sex: absent, as the interface allows.
            if (HealthPermission.getReadPermission(WeightRecord::class) in granted) {
                latest(WeightRecord::class)?.let { result.put("weightKg", it.weight.inKilograms) }
            }
            if (HealthPermission.getReadPermission(HeightRecord::class) in granted) {
                latest(HeightRecord::class)?.let { result.put("heightCm", it.height.inMeters * 100) }
            }
            call.resolve(result)
        }
    }

    private suspend fun <T : androidx.health.connect.client.records.Record> latest(type: kotlin.reflect.KClass<T>): T? =
        client.readRecords(
            ReadRecordsRequest(type, TimeRangeFilter.before(Instant.now()), ascendingOrder = false, pageSize = 1),
        ).records.firstOrNull()

    @PluginMethod
    fun readActiveEnergy(call: PluginCall) {
        val zone = ZoneId.systemDefault()
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            // Not allowed: no days, as on iOS, instead of a SecurityException.
            if (HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class) !in client.permissionController.getGrantedPermissions()) {
                return@run call.resolve(JSObject().put("days", JSArray()))
            }
            // Local days, summed by the system across sources without double counting (AC-7.11).
            val groups = client.aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = setOf(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL),
                    timeRangeFilter = TimeRangeFilter.between(
                        LocalDateTime.ofInstant(from, zone).toLocalDate().atStartOfDay(),
                        LocalDateTime.ofInstant(to, zone),
                    ),
                    timeRangeSlicer = Period.ofDays(1),
                ),
            )
            val days = JSArray()
            for (group in groups) {
                val kcal = group.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL] ?: continue
                days.put(JSObject().put("date", group.startTime.toLocalDate().toString()).put("kcal", kcal.inKilocalories))
            }
            call.resolve(JSObject().put("days", days))
        }
    }

    @PluginMethod
    fun writeMeal(call: PluginCall) {
        val id = call.getString("id")
        val eaten = instant(call, "date")
        if (id == null || eaten == null) return call.reject("id and date are required")
        val version = (call.getInt("version") ?: 0).toLong()
        val grams = { key: String -> Mass.grams(maxOf(0.0, call.getDouble(key) ?: 0.0)) }
        val offset = ZoneId.systemDefault().rules.getOffset(eaten)
        run(call) {
            client.insertRecords(
                listOf(
                    NutritionRecord(
                        // A record is an interval: one minute from the meal's time.
                        startTime = eaten,
                        startZoneOffset = offset,
                        endTime = eaten.plusSeconds(60),
                        endZoneOffset = offset,
                        metadata = Metadata.manualEntry(clientRecordId = id, clientRecordVersion = version),
                        energy = Energy.kilocalories(maxOf(0.0, call.getDouble("kcal") ?: 0.0)),
                        protein = grams("proteinG"),
                        totalFat = grams("fatG"),
                        totalCarbohydrate = grams("carbsG"),
                    ),
                ),
            )
            call.resolve()
        }
    }

    @PluginMethod
    fun deleteMeal(call: PluginCall) {
        val id = call.getString("id") ?: return call.reject("id is required")
        run(call) {
            client.deleteRecords(NutritionRecord::class, emptyList(), listOf(id))
            call.resolve()
        }
    }

    @PluginMethod
    fun listMeals(call: PluginCall) {
        val from = instant(call, "from") ?: return call.reject("from and to are required")
        val to = instant(call, "to") ?: return call.reject("from and to are required")
        run(call) {
            val meals = JSArray()
            var page: String? = null
            // Every page: a missed entry would be written again as a duplicate.
            do {
                val response = client.readRecords(
                    ReadRecordsRequest(
                        NutritionRecord::class,
                        TimeRangeFilter.between(from, to),
                        dataOriginFilter = setOf(DataOrigin(context.packageName)),
                        pageToken = page,
                    ),
                )
                for (r in response.records) {
                    val id = r.metadata.clientRecordId ?: continue
                    meals.put(JSObject().put("id", id).put("version", r.metadata.clientRecordVersion))
                }
                page = response.pageToken
            } while (page != null)
            call.resolve(JSObject().put("meals", meals))
        }
    }

    /** Health Connect's settings, or its page in Google Play when it is to be installed or updated. */
    @PluginMethod
    fun openSettings(call: PluginCall) {
        val intent = if (sdkStatus() == HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED) {
            Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PROVIDER&url=healthconnect%3A%2F%2Fonboarding"))
                .setPackage("com.android.vending")
        } else {
            Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS)
        }
        try {
            activity.startActivity(intent)
        } catch (e: Exception) {
            // No Play Store: the same page on the web.
            try {
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://play.google.com/store/apps/details?id=$PROVIDER")))
            } catch (e: Exception) {
                return call.reject("Nothing can open Health Connect")
            }
        }
        call.resolve()
    }

    private fun instant(call: PluginCall, key: String): Instant? =
        call.getString(key)?.let { runCatching { Instant.parse(it) }.getOrNull() }

    private companion object {
        const val PROVIDER = "com.google.android.apps.healthdata"
    }
}
