// Command keys reads and writes key files with the public Go SDK, for tests/key/go-keys.test.ts. The keys that it makes
// are random and hold nothing. It is built inside the module of the Go SDK, see .github/workflows/vectors.yml.
//
// Usage:
//
//	keys read <file> <message>                     the address of the key in the file, and its signature
//	keys create <file> <message>                   the same for a new key, after writing it to a new file
//	keys save <file> <message>                     the same, in place of a file that is there
//	keys verify <address> <message> <signature>    whether the signature is good
//
// Messages and signatures are hex.
package main

import (
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"

	"github.com/solana-foundation/solana-go/v2"

	"github.com/sentinel-official/sentinel-go-sdk/v3/key"
)

const (
	fileArgs   = 3
	verifyArgs = 4
)

var errUsage = errors.New("usage: keys read|create|save <file> <message>, or keys verify <address> <message> <signature>")

type signed struct {
	Address   string `json:"address"`
	Signature string `json:"signature"`
}

type verified struct {
	Valid bool `json:"valid"`
}

func main() {
	answer, err := run(os.Args[1:])
	if err == nil {
		err = json.NewEncoder(os.Stdout).Encode(answer)
	}

	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string) (any, error) {
	if len(args) == verifyArgs && args[0] == "verify" {
		return verify(args[1], args[2], args[3])
	}

	if len(args) != fileArgs {
		return nil, errUsage
	}

	message, err := hex.DecodeString(args[2])
	if err != nil {
		return nil, fmt.Errorf("reading message: %w", err)
	}

	privateKey, err := open(args[0], args[1])
	if err != nil {
		return nil, err
	}

	signature, err := privateKey.Sign(message)
	if err != nil {
		return nil, fmt.Errorf("signing: %w", err)
	}

	return signed{Address: privateKey.PublicKey().String(), Signature: hex.EncodeToString(signature[:])}, nil
}

func open(action, path string) (solana.PrivateKey, error) {
	if action == "read" {
		return key.Load(path, "")
	}

	privateKey, err := solana.NewRandomPrivateKey()
	if err != nil {
		return nil, fmt.Errorf("generating key: %w", err)
	}

	switch action {
	case "create":
		return privateKey, key.Create(path, privateKey, "")
	case "save":
		return privateKey, key.Save(path, privateKey, "")
	default:
		return nil, errUsage
	}
}

func verify(address, message, signature string) (any, error) {
	publicKey, err := solana.PublicKeyFromBase58(address)
	if err != nil {
		return nil, fmt.Errorf("reading address: %w", err)
	}

	payload, err := hex.DecodeString(message)
	if err != nil {
		return nil, fmt.Errorf("reading message: %w", err)
	}

	raw, err := hex.DecodeString(signature)
	if err != nil {
		return nil, fmt.Errorf("reading signature: %w", err)
	}

	if len(raw) != len(solana.Signature{}) {
		return nil, fmt.Errorf("reading signature: %d bytes", len(raw))
	}

	return verified{Valid: publicKey.Verify(payload, solana.SignatureFromBytes(raw))}, nil
}
