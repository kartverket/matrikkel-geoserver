package no.kartverket.geoserver.logging

import jakarta.servlet.FilterChain
import jakarta.servlet.ServletRequest
import jakarta.servlet.ServletResponse
import jakarta.servlet.http.HttpServletRequest
import java.util.UUID
import org.apache.logging.log4j.ThreadContext
import org.geoserver.filters.GeoServerFilter

/**
 * Legger `X-Request-ID` (satt av auth-proxy) i Log4j2 ThreadContext som `requestId`,
 * slik at alle loggmeldinger og stacktraces fra requesten kan korreleres med proxyens logg.
 */
class RequestIdFilter : GeoServerFilter {

    override fun doFilter(request: ServletRequest, response: ServletResponse, chain: FilterChain) {
        ThreadContext.put(MDC_KEY, resolveRequestId(request))
        try {
            chain.doFilter(request, response)
        } finally {
            ThreadContext.remove(MDC_KEY)
        }
    }

    companion object {
        const val HEADER = "X-Request-ID"
        const val MDC_KEY = "requestId"

        // Headeren er klientstyrt input som havner i loggene, så den valideres.
        private val validId = Regex("[A-Za-z0-9._-]{1,128}")

        fun resolveRequestId(request: ServletRequest): String {
            val header = (request as? HttpServletRequest)?.getHeader(HEADER)
            return if (header != null && validId.matches(header)) header else UUID.randomUUID().toString()
        }
    }
}
