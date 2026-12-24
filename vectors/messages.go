package main

import (
	"bytes"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"

	bin "github.com/gagliardetto/binary"
	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-go-sdk/v3/auth"
	"github.com/sentinel-official/sentinel-go-sdk/v3/nodeapi"
	"github.com/sentinel-official/sentinel-go-sdk/v3/providerapi"
	"github.com/sentinel-official/sentinel-go-sdk/v3/service"
	"github.com/sentinel-official/sentinel-go-sdk/v3/voucher"
)

const (
	issuedUnix   = 1_800_000_000
	vectorsPerID = 20
)

func apiRequests() ([]any, error) {
	random := newStream("api-request")
	cases := []struct {
		body   []byte
		method string
		path   string
		unix   int64
	}{
		{method: http.MethodGet, path: "/v1/metadata", unix: issuedUnix},
		{method: http.MethodDelete, path: "/v1/sessions/abc", unix: 0},
		{body: []byte("{}"), method: http.MethodPost, path: "/v1/sessions", unix: -1},
		{body: []byte{0, 255}, method: http.MethodPost, path: "/", unix: math.MaxInt64},
		{method: "", path: "", unix: math.MinInt64},
		{method: http.MethodGet, path: "/ü/€/😀?a=b&c=%20", unix: issuedUnix},
		{method: strings.Repeat("M", 256), path: "/long-method", unix: issuedUnix},
		{method: http.MethodGet, path: "/" + strings.Repeat("p", math.MaxUint16), unix: issuedUnix},
	}

	for len(cases) < vectorsPerID {
		cases = append(cases, struct {
			body   []byte
			method string
			path   string
			unix   int64
		}{random.bytes(int(random.below(200))), http.MethodPost, "/v1/" + hex.EncodeToString(random.bytes(9)),
			int64(random.below(1 << 33))})
	}

	out := make([]any, 0, len(cases))

	for _, c := range cases {
		key := random.key()
		nonce := auth.Nonce(random.bytes(len(auth.Nonce{})))
		message := auth.RequestMessage(c.method, c.path, c.body, c.unix, nonce)
		signed := auth.RequestSignature{
			Nonce:      nonce,
			Signature:  auth.Sign(key, auth.DomainAPIRequest, message),
			SignedUnix: c.unix,
			Signer:     key.PublicKey(),
		}

		if err := auth.Verify(signed.Signer, auth.DomainAPIRequest, message, signed.Signature); err != nil {
			return nil, err
		}

		header := http.Header{}
		signed.Apply(header)

		headers := fields{}
		for name := range header {
			headers[strings.ToLower(name)] = header.Get(name)
		}

		out = append(out, fields{
			"body": hex.EncodeToString(c.body), "headers": headers, "message": hex.EncodeToString(message),
			"method": c.method, "nonce": hex.EncodeToString(nonce[:]), "path": c.path, "seed": seedOf(key),
			"signature": hex.EncodeToString(signed.Signature), "signedUnix": strconv.FormatInt(c.unix, 10),
		})
	}

	return out, nil
}

func domains() ([]any, error) {
	known := []struct {
		text string
		want auth.Domain
	}{
		{"sentinel-dvpn/api-request/v1", auth.DomainAPIRequest},
		{"sentinel-dvpn/channel-voucher/v1", voucher.DomainChannel},
		{"sentinel-dvpn/lease-voucher/v1", voucher.DomainLease},
		{"sentinel-dvpn/node-metadata/v1", auth.DomainNodeMetadata},
		{"sentinel-dvpn/provider-metadata/v1", auth.DomainProviderMetadata},
		{"sentinel-dvpn/ticket/v1", auth.DomainTicket},
		{"sentinel-dvpn/ticket-request/v1", auth.DomainTicketRequest},
	}

	out := make([]any, 0, len(known))

	for _, domain := range known {
		if auth.NewDomain(domain.text) != domain.want {
			return nil, fmt.Errorf("the SDK does not use the domain %q", domain.text)
		}

		out = append(out, fields{"bytes": hex.EncodeToString(domain.want[:]), "text": domain.text})
	}

	return out, nil
}

func nodeMetadata() ([]any, error) {
	random := newStream("node-metadata")
	out := make([]any, 0, vectorsPerID)

	for i := range vectorsPerID {
		key := random.key()
		metadata := nodeapi.Metadata{
			API:          nodeapi.APIInfo{TLSSHA256: hex.EncodeToString(random.bytes(32)), URLs: []string{"https://node.example:9443"}},
			Bandwidth:    nodeapi.Bandwidth{DownloadBytesPerSecond: random.uint64(), UploadBytesPerSecond: random.below(1 << 40)},
			ExpiresAt:    issuedUnix + 3600,
			HandshakeDNS: i%2 == 0,
			IssuedAt:     issuedUnix,
			Location:     nodeapi.Location{Country: "DE"},
			Node:         random.publicKey(),
			Operator:     key.PublicKey(),
			Owner:        random.publicKey(),
			Peers:        nodeapi.Peers{Current: uint32(random.below(250)), Max: 250},
			ProgramID:    random.publicKey(),
			SDKVersion:   "v3.0.0",
			Service: service.ServiceMetadata{
				Name:    "wireguard",
				Payload: json.RawMessage(`{"port":51820,"public_key":"test"}`),
			},
			Settlement: nodeapi.Settlement{
				HeartbeatSeconds: 30, MinChannelPrepayBytes: random.uint64(), MinChannelPrepaySeconds: 60,
				Prices: nodeapi.Prices{ChannelPricePerGB: random.uint64(), ChannelPricePerHour: math.MaxUint64},
			},
			Version: auth.MetadataVersion,
		}

		if i%2 == 1 {
			// Go writes <, > and & as \u003c and so on: whoever builds the payload again gets other bytes.
			city, latitude, longitude := "Köln <&> \u2028", 50.9375, -6.9603
			metadata.Location = nodeapi.Location{City: &city, Country: "DE", Latitude: &latitude, Longitude: &longitude}
		}

		signed, err := nodeapi.SignMetadata(key, metadata)
		if err != nil {
			return nil, err
		}

		vector, err := signedMessage(key, auth.DomainNodeMetadata, signed)
		if err != nil {
			return nil, err
		}

		out = append(out, vector)
	}

	return out, nil
}

func providerMetadata() ([]any, error) {
	random := newStream("provider-metadata")
	out := make([]any, 0, vectorsPerID)

	for i := range vectorsPerID {
		key := random.key()
		metadata := providerapi.Metadata{
			API:        providerapi.APIInfo{TLSSHA256: hex.EncodeToString(random.bytes(32)), URLs: []string{"https://provider.example"}},
			ExpiresAt:  issuedUnix + 3600,
			IssuedAt:   issuedUnix,
			Nodes:      make([]solana.PublicKey, 0, i),
			Operator:   key.PublicKey(),
			Owner:      random.publicKey(),
			Plans:      []solana.PublicKey{random.publicKey()},
			ProgramID:  random.publicKey(),
			Provider:   random.publicKey(),
			SDKVersion: "v3.0.0",
			Version:    auth.MetadataVersion,
		}

		for range i {
			metadata.Nodes = append(metadata.Nodes, random.publicKey())
		}

		signed, err := providerapi.SignMetadata(key, metadata)
		if err != nil {
			return nil, err
		}

		vector, err := signedMessage(key, auth.DomainProviderMetadata, signed)
		if err != nil {
			return nil, err
		}

		out = append(out, vector)
	}

	return out, nil
}

// signatureChecks records what Go accepts. Other ed25519 libraries differ on the odd inputs.
func signatureChecks() ([]any, error) {
	random := newStream("signature-checks")
	key := random.key()
	message := voucher.ChannelMessage(random.publicKey(), issuedUnix, 5)
	good := voucher.Sign(key, message)

	flipped := good.Signature
	flipped[3] ^= 1

	// The order of the group added to S gives a second signature with the same meaning.
	order, err := hex.DecodeString("edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010")
	if err != nil {
		return nil, err
	}

	raised := good.Signature
	carry := 0

	for i, b := range order {
		sum := int(raised[32+i]) + int(b) + carry
		raised[32+i] = byte(sum)
		carry = sum >> 8
	}

	var identity, identityAgain, orderTwo solana.PublicKey

	identity[0] = 1

	for i := range identityAgain {
		identityAgain[i], orderTwo[i] = 0xff, 0xff
	}

	identityAgain[0], identityAgain[31] = 0xee, 0x7f
	orderTwo[0], orderTwo[31] = 0xec, 0x7f

	emptyWithIdentity := make([]byte, 64)
	emptyWithIdentity[0] = 1

	other := message
	other[79] ^= 1

	cases := []struct {
		message   voucher.Message
		name      string
		signature []byte
		signer    solana.PublicKey
	}{
		{message, "good", good.Signature[:], key.PublicKey()},
		{other, "other message", good.Signature[:], key.PublicKey()},
		{message, "other signer", good.Signature[:], random.key().PublicKey()},
		{message, "one bit changed", flipped[:], key.PublicKey()},
		{message, "S raised by the group order", raised[:], key.PublicKey()},
		{message, "63 bytes", good.Signature[:63], key.PublicKey()},
		{message, "65 bytes", append(good.Signature[:], 0), key.PublicKey()},
		{message, "empty", nil, key.PublicKey()},
		{message, "all zero", make([]byte, 64), key.PublicKey()},
		{message, "signer is the neutral point", emptyWithIdentity, identity},
		{message, "signer is the neutral point, written another way", emptyWithIdentity, identityAgain},
		{message, "signer has order two", emptyWithIdentity, orderTwo},
		{message, "signer is all zero", emptyWithIdentity, solana.PublicKey{}},
	}

	out := make([]any, 0, len(cases))
	for _, c := range cases {
		out = append(out, fields{
			"message": hex.EncodeToString(c.message[:]), "name": c.name, "signature": hex.EncodeToString(c.signature),
			"signer": c.signer.String(), "valid": voucher.Verify(c.signer, c.message, c.signature) == nil,
		})
	}

	return out, nil
}

func ticketRequests() ([]any, error) {
	random := newStream("ticket-request")
	out := make([]any, 0, vectorsPerID)

	for i := range vectorsPerID {
		key := random.key()
		request := auth.TicketRequest{
			Version:       auth.TicketVersion,
			Subscription:  random.publicKey(),
			Node:          random.publicKey(),
			Provider:      random.publicKey(),
			RequestedUnix: edgeInt(random, i),
			Nonce:         auth.Nonce(random.bytes(16)),
		}
		signed := auth.SignTicketRequest(key, request)

		decoded, err := auth.DecodeTicketRequest(signed.Encode())
		if err != nil {
			return nil, err
		}

		if decoded != signed {
			return nil, fmt.Errorf("ticket request %d does not survive decoding", i)
		}

		borsh, err := bin.MarshalBorsh(request)
		if err != nil {
			return nil, err
		}

		out = append(out, fields{
			"encoded": signed.Encode(), "message": hex.EncodeToString(borsh), "request": shown(request),
			"seed": seedOf(key), "signature": hex.EncodeToString(signed.Signature[:]),
		})
	}

	return out, nil
}

func tickets() ([]any, error) {
	random := newStream("ticket")
	out := make([]any, 0, vectorsPerID)

	for i := range vectorsPerID {
		key := random.key()
		ticket := auth.Ticket{
			Version:        auth.TicketVersion,
			Provider:       random.publicKey(),
			Node:           random.publicKey(),
			User:           random.publicKey(),
			Subscription:   random.publicKey(),
			IssuedUnix:     edgeInt(random, i),
			ExpiresUnix:    edgeInt(random, i+1),
			DataCapBytes:   edgeUint(random, i),
			MaxConnections: uint8(random.below(256)),
			Nonce:          auth.Nonce(random.bytes(16)),
		}
		signed := auth.SignTicket(key, ticket)
		hash := ticket.Hash()

		decoded, err := auth.DecodeTicket(signed.Encode())
		if err != nil {
			return nil, err
		}

		if decoded != signed {
			return nil, fmt.Errorf("ticket %d does not survive decoding", i)
		}

		borsh, err := bin.MarshalBorsh(ticket)
		if err != nil {
			return nil, err
		}

		out = append(out, fields{
			"encoded": signed.Encode(), "hash": hex.EncodeToString(hash[:]), "message": hex.EncodeToString(borsh),
			"seed": seedOf(key), "signature": hex.EncodeToString(signed.Signature[:]), "ticket": shown(ticket),
		})
	}

	return out, nil
}

func vouchers() ([]any, error) {
	random := newStream("voucher")
	out := make([]any, 0, 2*vectorsPerID)

	for i := range 2 * vectorsPerID {
		key := random.key()
		subject := random.publicKey()
		openedAt := edgeInt(random, i/2)
		cumulative := edgeUint(random, i/2)

		kind, message := "channel", voucher.ChannelMessage(subject, openedAt, cumulative)
		if i%2 == 1 {
			kind, message = "lease", voucher.LeaseMessage(subject, openedAt, cumulative)
		}

		signed := voucher.Sign(key, message)
		if err := voucher.Verify(key.PublicKey(), message, signed.Signature[:]); err != nil {
			return nil, err
		}

		out = append(out, fields{
			"cumulative": u64(signed.CumulativeAmount), "kind": kind, "message": hex.EncodeToString(message[:]),
			"openedAt": strconv.FormatInt(openedAt, 10), "seed": seedOf(key),
			"signature": hex.EncodeToString(signed.Signature[:]), "signer": key.PublicKey().String(),
			"subject": subject.String(),
		})
	}

	return out, nil
}

func edgeInt(random *stream, index int) int64 {
	edges := []int64{0, 1, -1, 1<<53 - 1, 1<<53 + 1, math.MaxInt64, math.MinInt64}
	if index < len(edges) {
		return edges[index]
	}

	return int64(random.below(1 << 33))
}

func edgeUint(random *stream, index int) uint64 {
	edges := []uint64{0, 1, 1<<53 - 1, 1<<53 + 1, 1 << 63, math.MaxUint64}
	if index < len(edges) {
		return edges[index]
	}

	return random.uint64()
}

func seedOf(key solana.PrivateKey) string { return hex.EncodeToString(key[:32]) }

func signedMessage(key solana.PrivateKey, domain auth.Domain, signed auth.SignedMessage) (any, error) {
	if err := signed.Verify(domain); err != nil {
		return nil, err
	}

	wire, err := json.Marshal(signed)
	if err != nil {
		return nil, err
	}

	if !bytes.Contains(wire, signed.Payload) {
		return nil, fmt.Errorf("the payload changes on its way into JSON")
	}

	return fields{
		"payload": string(signed.Payload), "seed": seedOf(key), "signature": hex.EncodeToString(signed.Signature),
		"signer": signed.Signer.String(), "wire": string(wire),
	}, nil
}
