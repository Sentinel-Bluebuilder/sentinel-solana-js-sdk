// Every instruction builder, by its name in the IDL. The program fails when the IDL has one that is missing here.
package main

import (
	"github.com/sentinel-official/sentinel-programs/clients/go/distributor"
	"github.com/sentinel-official/sentinel-programs/clients/go/dvpn"
)

//nolint:gochecknoglobals
var distributorBuilders = map[string]any{
	"claim":               distributor.BuildClaimInstruction,
	"close_bitmap":        distributor.BuildCloseBitmapInstruction,
	"finalize_genesis":    distributor.BuildFinalizeGenesisInstruction,
	"initialize_bitmap":   distributor.BuildInitializeBitmapInstruction,
	"initialize_config":   distributor.BuildInitializeConfigInstruction,
	"initialize_roots":    distributor.BuildInitializeRootsInstruction,
	"set_total_claimable": distributor.BuildSetTotalClaimableInstruction,
	"stage_abandon":       distributor.BuildStageAbandonInstruction,
	"stage_finalize":      distributor.BuildStageFinalizeInstruction,
	"stage_init":          distributor.BuildStageInitInstruction,
	"stage_write":         distributor.BuildStageWriteInstruction,
	"sweep_vault_excess":  distributor.BuildSweepVaultExcessInstruction,
	"withdraw_vested":     distributor.BuildWithdrawVestedInstruction,
	"write_roots_chunk":   distributor.BuildWriteRootsChunkInstruction,
}

//nolint:gochecknoglobals
var dvpnBuilders = map[string]any{
	"accept_authority":          dvpn.BuildAcceptAuthorityInstruction,
	"close_channel":             dvpn.BuildCloseChannelInstruction,
	"close_grant":               dvpn.BuildCloseGrantInstruction,
	"close_lease":               dvpn.BuildCloseLeaseInstruction,
	"close_node":                dvpn.BuildCloseNodeInstruction,
	"close_plan":                dvpn.BuildClosePlanInstruction,
	"close_provider":            dvpn.BuildCloseProviderInstruction,
	"close_subscription":        dvpn.BuildCloseSubscriptionInstruction,
	"delist_node":               dvpn.BuildDelistNodeInstruction,
	"delist_plan":               dvpn.BuildDelistPlanInstruction,
	"delist_provider":           dvpn.BuildDelistProviderInstruction,
	"fund_channels":             dvpn.BuildFundChannelsInstruction,
	"fund_leases":               dvpn.BuildFundLeasesInstruction,
	"initialize_config":         dvpn.BuildInitializeConfigInstruction,
	"list_node":                 dvpn.BuildListNodeInstruction,
	"list_plan":                 dvpn.BuildListPlanInstruction,
	"list_provider":             dvpn.BuildListProviderInstruction,
	"open_channel":              dvpn.BuildOpenChannelInstruction,
	"open_grant":                dvpn.BuildOpenGrantInstruction,
	"open_lease":                dvpn.BuildOpenLeaseInstruction,
	"open_node":                 dvpn.BuildOpenNodeInstruction,
	"open_plan":                 dvpn.BuildOpenPlanInstruction,
	"open_provider":             dvpn.BuildOpenProviderInstruction,
	"open_subscription":         dvpn.BuildOpenSubscriptionInstruction,
	"propose_authority":         dvpn.BuildProposeAuthorityInstruction,
	"redeem_channel_streams":    dvpn.BuildRedeemChannelStreamsInstruction,
	"redeem_channel_vouchers":   dvpn.BuildRedeemChannelVouchersInstruction,
	"redeem_lease_streams":      dvpn.BuildRedeemLeaseStreamsInstruction,
	"redeem_lease_vouchers":     dvpn.BuildRedeemLeaseVouchersInstruction,
	"set_params":                dvpn.BuildSetParamsInstruction,
	"set_paused_mask":           dvpn.BuildSetPausedMaskInstruction,
	"set_treasury":              dvpn.BuildSetTreasuryInstruction,
	"start_close_channel":       dvpn.BuildStartCloseChannelInstruction,
	"start_close_lease":         dvpn.BuildStartCloseLeaseInstruction,
	"sweep_config_fees":         dvpn.BuildSweepConfigFeesInstruction,
	"sweep_node_fees":           dvpn.BuildSweepNodeFeesInstruction,
	"sweep_provider_fees":       dvpn.BuildSweepProviderFeesInstruction,
	"update_grant":              dvpn.BuildUpdateGrantInstruction,
	"update_node":               dvpn.BuildUpdateNodeInstruction,
	"update_plan":               dvpn.BuildUpdatePlanInstruction,
	"update_provider":           dvpn.BuildUpdateProviderInstruction,
	"withdraw_node_bond":        dvpn.BuildWithdrawNodeBondInstruction,
	"withdraw_node_revenue":     dvpn.BuildWithdrawNodeRevenueInstruction,
	"withdraw_provider_balance": dvpn.BuildWithdrawProviderBalanceInstruction,
	"withdraw_provider_bond":    dvpn.BuildWithdrawProviderBondInstruction,
	"withdraw_provider_revenue": dvpn.BuildWithdrawProviderRevenueInstruction,
	"withdraw_user_balance":     dvpn.BuildWithdrawUserBalanceInstruction,
}
