package no.kartverket.geoserver.logging

import jakarta.servlet.FilterChain
import jakarta.servlet.ServletRequest
import jakarta.servlet.ServletResponse
import jakarta.servlet.http.HttpServletRequest
import org.apache.logging.log4j.ThreadContext
import org.geoserver.filters.GeoServerFilter

/**
 * Legger `x-request-id` (satt av auth-proxy) i Log4j2 ThreadContext som `request_id`, likt
 * MDCRequestIdValve i matrikkel, slik at loggmeldinger og stacktraces kan korreleres med proxyens
 * logg. Mangler headeren, settes ingenting.
 */
class RequestIdFilter : GeoServerFilter {

    override fun doFilter(request: ServletRequest, response: ServletResponse, chain: FilterChain) {
        val requestId = validRequestId(request)
        if (requestId != null) ThreadContext.put(MDC_KEY, requestId)
        try {
            chain.doFilter(request, response)
        } finally {
            if (requestId != null) ThreadContext.remove(MDC_KEY)
        }
    }

    companion object {
        const val HEADER = "x-request-id"
        const val MDC_KEY = "request_id"

        // Headeren er klientstyrt input som havner i loggene, så den valideres.
        private val validId = Regex("[A-Za-z0-9._-]{1,128}")

        private fun validRequestId(request: ServletRequest): String? =
            (request as? HttpServletRequest)?.getHeader(HEADER)?.takeIf { validId.matches(it) }
    }
}
