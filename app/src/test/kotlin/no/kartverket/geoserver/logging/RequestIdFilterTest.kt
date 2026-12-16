package no.kartverket.geoserver.logging

import jakarta.servlet.FilterChain
import jakarta.servlet.ServletResponse
import jakarta.servlet.http.HttpServletRequest
import java.lang.reflect.Proxy
import org.apache.logging.log4j.ThreadContext
import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertNull
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows

class RequestIdFilterTest {

    private val filter = RequestIdFilter()
    private val response = Proxy.newProxyInstance(
        javaClass.classLoader,
        arrayOf(ServletResponse::class.java),
    ) { _, _, _ -> null } as ServletResponse

    private fun requestWithHeader(value: String?): HttpServletRequest =
        Proxy.newProxyInstance(
            javaClass.classLoader,
            arrayOf(HttpServletRequest::class.java),
        ) { _, method, args ->
            if (method.name == "getHeader" && args[0] == "x-request-id") value else null
        } as HttpServletRequest

    private fun requestIdSeenIn(header: String?): String? {
        var seen: String? = null
        filter.doFilter(requestWithHeader(header), response, FilterChain { _, _ -> seen = ThreadContext.get("request_id") })
        return seen
    }

    @Test
    fun `bruker header og rydder ThreadContext`() {
        assertEquals("abc-123", requestIdSeenIn("abc-123"))
        assertNull(ThreadContext.get("request_id"))
    }

    @Test
    fun `setter ingenting når header mangler eller er ugyldig`() {
        for (header in listOf(null, "", "bad value\nforged")) {
            assertNull(requestIdSeenIn(header))
        }
    }

    @Test
    fun `rydder ThreadContext når kjeden kaster`() {
        assertThrows<IllegalStateException> {
            filter.doFilter(requestWithHeader("x"), response, FilterChain { _, _ -> throw IllegalStateException() })
        }
        assertNull(ThreadContext.get("request_id"))
    }
}
