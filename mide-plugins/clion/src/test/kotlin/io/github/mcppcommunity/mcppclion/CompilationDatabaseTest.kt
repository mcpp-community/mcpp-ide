package io.github.mcppcommunity.mcppclion

import com.google.gson.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File

class CompilationDatabaseTest {
    @get:Rule val temp = TemporaryFolder()

    private fun summary(file: File?, status: String = "ok") = JsonObject().apply {
        add("lastBuild", JsonObject().apply { addProperty("status", status) })
        addProperty("compileDatabase", file?.invariantSeparatorsPath)
    }

    @Test
    fun aRootDatabaseSurvivesRepeatedDiscoveryAndTakesPrecedence() {
        val root = temp.newFile("compile_commands.json").apply { writeText("user data") }
        val record = temp.newFolder("target").resolve(root.name).apply { writeText("[]") }
        assertEquals(root, compilationDatabase(temp.root, null))
        assertEquals(root, compilationDatabase(temp.root, summary(record)))
        assertEquals("user data", root.readText())
        assertEquals("[]", record.readText())
    }

    @Test
    fun onlyTheReportedSuccessfulBuildCanSupplyAnInTreeDatabase() {
        val base = temp.newFolder("a project")
        val record = temp.newFolder(base.name, "target", "dev").resolve("compile_commands.json")
        val other = temp.newFile("compile_commands.json")
        assertNull(compilationDatabase(base, summary(record)))
        record.writeText("[]")
        assertEquals(record, compilationDatabase(base, summary(record)))
        assertNull(compilationDatabase(base, null))
        assertNull(compilationDatabase(base, summary(null)))
        assertNull(compilationDatabase(base, summary(record, "failed")))
        assertNull(compilationDatabase(base, summary(other)))
        assertNull(compilationDatabase(base, summary(File("compile_commands.json"))))
        assertNull(compilationDatabase(base, summary(base.resolve("unrelated.json").apply { writeText("[]") })))
        assertFalse(base.resolve("compile_commands.json").exists())
    }

    @Test
    fun refreshFollowsOnlySuccessfulBuildsAndTestsInThisPackage() {
        val job = JsonObject().apply {
            addProperty("kind", "build")
            addProperty("status", "ok")
            addProperty("root", temp.root.invariantSeparatorsPath)
        }
        assertTrue(databaseJob(temp.root, job))
        assertFalse(databaseJob(temp.newFolder(), job))
        job.addProperty("kind", "test")
        assertTrue(databaseJob(temp.root, job))
        job.addProperty("status", "failed")
        assertFalse(databaseJob(temp.root, job))
        job.addProperty("kind", "clean")
        job.addProperty("status", "ok")
        assertFalse(databaseJob(temp.root, job))
    }
}
