# Source of the test program

`dvpn-devnet.so` is the Sentinel dVPN program as it runs on Solana devnet. The tests load it into LiteSVM.

| What | Value |
|---|---|
| Program | `J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs` on devnet |
| Deployed in slot | 517924537 |
| Compared with devnet in slot | 536556655, all bytes equal |
| Size | 990472 bytes |
| SHA-256 | `f073c99e8ecae3a65de85dd2fd1cf143004dd0c077b948b1f1ed680ffa3882d9` |
| Licence | Sentinel dVPN License, as the program itself |

Get it again:

```sh
solana program dump --url devnet J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs tests/fixtures/dvpn-devnet.so
sha256sum tests/fixtures/dvpn-devnet.so
```

Another hash means that the program was upgraded. Then the interface in `idl/` has to be compared too, and this table
gets the new slot, size and hash.
