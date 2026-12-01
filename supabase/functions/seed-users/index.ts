// Keep a tombstone so redeploying also disables older hosted copies.
Deno.serve(() => new Response("Bulk seeding is disabled.", { status: 410 }));
