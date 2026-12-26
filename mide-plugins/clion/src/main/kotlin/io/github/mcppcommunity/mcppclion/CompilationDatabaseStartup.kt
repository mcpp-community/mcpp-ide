// The backend already reports the path used by the build. Only CLion owns the workspace
// and the decision to load a compilation database belongs to the user.
package io.github.mcppcommunity.mcppclion

import com.google.gson.JsonObject
import com.intellij.ide.trustedProjects.TrustedProjects
import com.intellij.notification.Notification
import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.application.ApplicationManager
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity
import com.intellij.openapi.util.text.StringUtil
import com.intellij.openapi.vfs.LocalFileSystem
import com.intellij.openapi.vfs.VirtualFile
import com.jetbrains.cidr.cpp.compdb.CompDBUtil
import com.jetbrains.cidr.project.workspace.CidrWorkspaceManager
import com.jetbrains.cidr.project.workspace.CidrWorkspaceState
import java.io.File
import java.io.IOException
import java.util.concurrent.atomic.AtomicLong

private const val DATABASE = "compile_commands.json"

// A project may deliberately export a stable path at its root. Never guess a profile
// under target/ or read compiler arguments in the editor.
internal fun compilationDatabase(base: File, summary: JsonObject?): File? {
    val root = base.resolve(DATABASE)
    val candidate = if (root.isFile) root else {
        if (summary?.getAsJsonObject("lastBuild")?.get("status")?.asString != "ok") return null
        val path = summary.get("compileDatabase")?.takeIf { it.isJsonPrimitive && it.asJsonPrimitive.isString } ?: return null
        File(path.asString)
    }
    if (!candidate.isAbsolute || candidate.name != DATABASE || !candidate.isFile) return null
    return try {
        candidate.takeIf { it.toPath().toRealPath().startsWith(base.toPath().toRealPath()) }
    } catch (_: IOException) {
        null // Replaced during the build, or no longer readable.
    }
}

internal fun databaseJob(base: File, job: JsonObject): Boolean =
    job["status"]?.asString == "ok" && job["kind"]?.asString in setOf("build", "test") &&
        job["root"]?.asString?.let { File(it) == base } == true

class CompilationDatabaseStartup : ProjectActivity {
    override suspend fun execute(project: Project) {
        val base = project.basePath?.let(::File) ?: return
        if (!base.resolve("mcpp.toml").isFile || !TrustedProjects.isProjectTrusted(project)) return
        val session = McppSession.get(project)
        val databases = CompilationDatabases(project, session, base)
        session.on("job/finished") { if (databaseJob(base, it.asJsonObject)) databases.refresh() }
        // McppStartup owns session startup. It may already have completed before this activity runs.
        session.whenStarted(databases::refresh)
        if (session.initialized != null) databases.refresh()
    }
}

private class CompilationDatabases(private val project: Project, private val session: McppSession, private val base: File) {
    private val generation = AtomicLong()
    private var offered: VirtualFile? = null
    private var notification: Notification? = null

    private fun trusted() = !project.isDisposed && TrustedProjects.isProjectTrusted(project)

    fun refresh() {
        val ticket = generation.incrementAndGet()
        val app = ApplicationManager.getApplication()
        app.executeOnPooledThread {
            if (!trusted() || ticket != generation.get()) return@executeOnPooledThread
            val root = compilationDatabase(base, null)
            if (root != null) present(ticket, root)
            else session.request("project/summary", JsonObject().apply { addProperty("root", base.path) })
                .thenAcceptAsync { summary -> present(ticket, compilationDatabase(base, summary.asJsonObject)) }
        }
    }

    // Refresh on a worker. CLion watches the linked file through the VFS and owns reload policy.
    private fun present(ticket: Long, candidate: File?) {
        if (ticket != generation.get() || !trusted()) return
        val file = candidate?.let { LocalFileSystem.getInstance().refreshAndFindFileByIoFile(it) }
        file?.refresh(false, false)
        ApplicationManager.getApplication().invokeLater {
            if (ticket != generation.get() || !trusted() || file == offered) return@invokeLater
            notification?.expire()
            offered = file
            if (file == null || !file.isValid || hasWorkspace()) return@invokeLater
            val text = session.t("Use {0} for native C++ inspections? CLion will manage this project. To keep mcppls active, enable Also for projects CLion models in Settings | Tools | mcppls.",
                StringUtil.escapeXmlEntities(file.presentableUrl))
            notification = NotificationGroupManager.getInstance().getNotificationGroup("mcpp")
                .createNotification("mcpp", text, NotificationType.INFORMATION)
                .addAction(NotificationAction.createSimpleExpiring(session.t("Load compilation database")) {
                    if (trusted() && offered == file && file.isValid && !hasWorkspace()) {
                        // CLion stores the external project directory, not the JSON file itself.
                        CompDBUtil.linkCompDBProject(project, file.parent)
                    }
                }).also { it.notify(project) }
        }
    }

    private fun hasWorkspace() = CompDBUtil.isCompDBProject(project) ||
        CidrWorkspaceManager.getInstanceOrNull(project)?.workspaces?.values
            ?.any { it == CidrWorkspaceState.Loading || it == CidrWorkspaceState.Loaded } == true
}
