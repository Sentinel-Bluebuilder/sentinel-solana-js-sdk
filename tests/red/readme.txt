newSentinel gives the user the parts of the admin|src/sdk/sdk.ts|s/user: newUser\(read\)/user: newAdmin(read)/|tests/sdk/sdk.test.ts
providerUri gives all 128 bytes|src/program/program.ts|s/provider\.uriLen\)/128)/|tests/program/program.test.ts
findCause looks at the first error only|src/core/wrap-error.ts|s/causesOf\(error\)\.find/[error].find/|tests/paymaster/client.test.ts tests/chain/sending.test.ts
findChannelPda uses another seed|src/generated/dvpn/pdas/channel.ts|s/new Uint8Array\(\[\s*/new Uint8Array([1/|tests/chain/channels.test.ts
findPlanPda uses another seed|src/generated/dvpn/pdas/plan.ts|s/new Uint8Array\(\[\s*/new Uint8Array([1/|tests/chain/subscriptions.test.ts
findProviderPda uses another seed|src/generated/dvpn/pdas/provider.ts|s/new Uint8Array\(\[\s*/new Uint8Array([1/|tests/chain/subscriptions.test.ts
planProviderFilter looks one byte further|src/generated/dvpn/filters/plan.ts|s/(function planProviderFilter\(.*?offset: )(\d+)/$1 . ($2 + 1)/es|tests/generated/filters.test.ts
providerOwnerFilter looks one byte further|src/generated/dvpn/filters/provider.ts|s/(function providerOwnerFilter\(.*?offset: )(\d+)/$1 . ($2 + 1)/es|tests/generated/filters.test.ts
subscriptionProviderFilter looks one byte further|src/generated/dvpn/filters/subscription.ts|s/(function subscriptionProviderFilter\(.*?offset: )(\d+)/$1 . ($2 + 1)/es|tests/generated/filters.test.ts
termsOf swaps the prices|src/session/session.ts|s/=== 'per_hour' \? channelPricePerHour : channelPricePerGb/=== 'per_gb' ? channelPricePerHour : channelPricePerGb/|tests/session/session.test.ts
