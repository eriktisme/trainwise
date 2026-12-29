-- What the Subscription tab in the console reads beside the Timeline's columns. Never the product's ID, since billing says which one it is.
GRANT SELECT (kind, store, billing, renews, had_trial, read_at) ON athletes.entitlements TO trainwise_console;
