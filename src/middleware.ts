import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'

export async function middleware(request: NextRequest) {
    const { pathname } = request.nextUrl

    // Static assets need no session check
    if (
        pathname.startsWith('/_next') ||
        pathname.startsWith('/api') ||
        pathname.startsWith('/static') ||
        pathname.includes('/public/') ||
        pathname.match(/\.(css|js|json|png|jpg|jpeg|svg|ico|webp|woff|woff2)$/)
    ) {
        return NextResponse.next()
    }

    // Refreshes the session cookie when needed
    let response = NextResponse.next({
        request: {
            headers: request.headers,
        },
    })

    const supabase = createServerClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        {
            cookies: {
                getAll() {
                    return request.cookies.getAll()
                },
                setAll(cookiesToSet) {
                    cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
                    response = NextResponse.next({ request })
                    cookiesToSet.forEach(({ name, value, options }) =>
                        response.cookies.set(name, value, options)
                    )
                },
            },
        }
    )

    const protectedRoutes = ['/dashboard', '/transactions', '/wallets', '/goals', '/salaries', '/reports', '/settings', '/subscription']
    const authRoutes = ['/login', '/register']
    const publicRoutes = ['/privacy-policy']

    const isProtectedRoute = protectedRoutes.some(route => pathname.startsWith(route))
    const isAuthRoute = authRoutes.some(route => pathname.startsWith(route))
    const isPublicRoute = publicRoutes.some(route => pathname.startsWith(route))

    // getClaims verifies the session JWT locally with the project's public key
    // (and still refreshes an expired session), so most requests skip the
    // round-trip to Supabase Auth. With a legacy symmetric JWT secret it falls
    // back to getUser(). Pages and actions still verify via getCurrentUser().
    const { data: claimsData } = await supabase.auth.getClaims()
    const user = claimsData?.claims?.sub ? claimsData.claims : null

    // Redirect to login if accessing a protected route without being authenticated
    if (!user && isProtectedRoute && !isAuthRoute && !isPublicRoute) {
        const loginUrl = new URL('/login', request.url)
        loginUrl.searchParams.set('redirectTo', pathname + request.nextUrl.search)
        return NextResponse.redirect(loginUrl)
    }

    // Redirect to dashboard if an authenticated user attempts to access login/register
    // A session ended elsewhere (logout on another device) still has a validly
    // signed token. Pages reject it, so sending it back to the dashboard would
    // loop: ask Supabase Auth here, which also clears the dead cookies.
    if (user && isAuthRoute) {
        const { data } = await supabase.auth.getUser()
        if (data.user) return NextResponse.redirect(new URL('/dashboard', request.url))
    }

    return response
}

export const config = {
    matcher: [
        '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
    ],
}
