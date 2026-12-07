
// import "jsr:@supabase/functions-js/edge-runtime.d.ts";
// import { withSupabase } from "jsr:@supabase/server@^1";

// const corsHeaders = {
//     "Access-Control-Allow-Origin": "*",
//     "Access-Control-Allow-Headers":
//         "authorization, x-client-info, apikey, content-type",
//     "Access-Control-Allow-Methods": "POST, OPTIONS",
// };

// function jsonResponse(
//     body: Record<string, unknown>,
//     status = 200
// ) {
//     return new Response(JSON.stringify(body), {
//         status,
//         headers: {
//             ...corsHeaders,
//             "Content-Type": "application/json",
//         },
//     });
// }

// export default {
//     fetch: withSupabase(
//         { auth: "user" },
//         async (req, ctx) => {
//             if (req.method === "OPTIONS") {
//                 return new Response("ok", {
//                     headers: corsHeaders,
//                 });
//             }

//             if (req.method !== "POST") {
//                 return jsonResponse(
//                     { error: "Use POST for this operation." },
//                     405
//                 );
//             }

//             try {
//                 // 1. Verify authenticated Platform Administrator.
//                 if (!ctx.userClaims?.id) {
//                     return jsonResponse(
//                         { error: "Authentication required." },
//                         401
//                     );
//                 }

//                 const {
//                     data: isPlatformAdmin,
//                     error: adminCheckError,
//                 } = await ctx.supabase.rpc("is_platform_admin");

//                 if (adminCheckError || isPlatformAdmin !== true) {
//                     return jsonResponse(
//                         {
//                             error:
//                                 "Only the platform administrator can resend business-owner access links.",
//                         },
//                         adminCheckError ? 500 : 403
//                     );
//                 }

//                 // 2. Validate business ID.
//                 const payload = await req.json() as {
//                     businessId?: unknown;
//                 };

//                 const businessId =
//                     typeof payload?.businessId === "string"
//                         ? payload.businessId.trim()
//                         : "";

//                 const uuidPattern =
//                     /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

//                 if (!uuidPattern.test(businessId)) {
//                     return jsonResponse(
//                         { error: "A valid business ID is required." },
//                         400
//                     );
//                 }

//                 // 3. Find the requested business.
//                 const {
//                     data: business,
//                     error: businessError,
//                 } = await ctx.supabaseAdmin
//                     .from("businesses")
//                     .select("id, name, slug")
//                     .eq("id", businessId)
//                     .maybeSingle();

//                 if (businessError) {
//                     console.error(
//                         "Business lookup failed:",
//                         businessError.message
//                     );

//                     return jsonResponse(
//                         { error: "Could not look up the business." },
//                         500
//                     );
//                 }

//                 if (!business) {
//                     return jsonResponse(
//                         { error: "Business not found." },
//                         404
//                     );
//                 }

//                 // 4. Find the active owner of this business.
//                 const {
//                     data: membership,
//                     error: membershipError,
//                 } = await ctx.supabaseAdmin
//                     .from("business_users")
//                     .select("user_id, role, status")
//                     .eq("business_id", business.id)
//                     .eq("role", "owner")
//                     .eq("status", "active")
//                     .maybeSingle();

//                 if (membershipError) {
//                     console.error(
//                         "Owner membership lookup failed:",
//                         membershipError.message
//                     );

//                     return jsonResponse(
//                         {
//                             error:
//                                 "Could not identify the active business owner.",
//                         },
//                         500
//                     );
//                 }

//                 if (!membership) {
//                     return jsonResponse(
//                         {
//                             error:
//                                 "This business has no active owner membership.",
//                         },
//                         404
//                     );
//                 }

//                 // 5. Retrieve the owner's Auth account.
//                 const {
//                     data: ownerData,
//                     error: ownerError,
//                 } = await ctx.supabaseAdmin.auth.admin.getUserById(
//                     membership.user_id
//                 );

//                 if (ownerError || !ownerData?.user) {
//                     console.error(
//                         "Owner Auth lookup failed:",
//                         ownerError?.message
//                     );

//                     return jsonResponse(
//                         { error: "The business owner's account was not found." },
//                         404
//                     );
//                 }

//                 const owner = ownerData.user;
//                 const email = owner.email?.trim().toLowerCase();

//                 if (!email) {
//                     return jsonResponse(
//                         { error: "The owner's account has no email address." },
//                         400
//                     );
//                 }


//                 // 6. Choose the correct link type.
//                 // Unconfirmed account = invitation.
//                 // Confirmed account = password recovery.
//                 const linkType = owner.email_confirmed_at
//                     ? "recovery"
//                     : "invite";

//                 // 7. Generate a fresh Supabase authentication token.
//                 const {
//                     data: linkData,
//                     error: linkError,
//                 } = await ctx.supabaseAdmin.auth.admin.generateLink({
//                     type: linkType,
//                     email,
//                 });

//                 const hashedToken = linkData?.properties?.hashed_token;

//                 if (linkError || !hashedToken) {
//                     console.error(
//                         "Access link generation failed:",
//                         linkError?.message
//                     );

//                     return jsonResponse(
//                         {
//                             error: "Could not generate a fresh owner access link.",
//                         },
//                         500
//                     );
//                 }

//                 // 8. Construct a direct link to the MUZAPH app.
//                 // The callback will verify this token using supabase.auth.verifyOtp().
//                 const appAccessLink =
//                     `posapp://auth/callback?token_hash=${encodeURIComponent(hashedToken)}` +
//                     `&type=${encodeURIComponent(linkType)}`;

//                 // 9. Return the direct app link.
//                 return jsonResponse({
//                     success: true,
//                     message:
//                         linkType === "invite"
//                             ? "A fresh invitation link has been generated."
//                             : "A password recovery link has been generated.",
//                     business: {
//                         id: business.id,
//                         name: business.name,
//                         slug: business.slug,
//                     },
//                     owner: {
//                         id: owner.id,
//                         email,
//                         role: "owner",
//                     },
//                     linkType,
//                     recoveryOrInvitationLink: appAccessLink,
//                 });

//             } catch (error) {
//                 console.error(
//                     "Unexpected owner access link error:",
//                     error instanceof Error
//                         ? error.message
//                         : "Unknown error"
//                 );

//                 return jsonResponse(
//                     {
//                         error:
//                             "An unexpected error occurred while generating the owner access link.",
//                     },
//                     500
//                 );
//             }
//         }
//     ),
// };
