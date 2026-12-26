// When an mcpp project opens, start its session and report language service problems.
package io.github.mcppcommunity.mcppclion

import com.intellij.notification.NotificationAction
import com.intellij.notification.NotificationGroupManager
import com.intellij.notification.NotificationType
import com.intellij.openapi.project.Project
import com.intellij.openapi.startup.ProjectActivity
import io.github.mcppcommunity.mcppclion.actions.Dispatch
import java.io.File

class McppStartup : ProjectActivity {
    override suspend fun execute(project: Project) {
        val base = project.basePath ?: return
        if (!File(base, "mcpp.toml").isFile) return
        val session = McppSession.get(project)
        // mcpp.toml and build.mcpp reach the backend's rules layer as they are opened and edited.
        io.github.mcppcommunity.mcppclion.editor.McppDocuments.get(project).install()
        session.start().thenAccept { init ->
            init.get("languageService")?.takeIf { it.isJsonObject }?.asJsonObject?.let { ls ->
                if (ls["state"].asString == "ok") return@let
                val n = NotificationGroupManager.getInstance().getNotificationGroup("mcpp")
                    .createNotification("mcpp", ls["message"].asString, NotificationType.WARNING)
                ls.getAsJsonArray("actions").forEach { a ->
                    n.addAction(NotificationAction.createSimpleExpiring(a.asJsonObject["title"].asString) { Dispatch.languageServiceAction(project, a.asJsonObject["id"].asString) })
                }
                n.notify(project)
            }
        }
    }
}
