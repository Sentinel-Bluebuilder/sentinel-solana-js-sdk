# Source of the test programs

The licence of both is the Sentinel dVPN License, as for the programs themselves.

## dvpn-devnet.so

`dvpn-devnet.so` is the Sentinel dVPN program as it runs on Solana devnet. The tests load it into LiteSVM.

| What                         | Value                                                              |
| ---------------------------- | ------------------------------------------------------------------ |
| Program                      | `J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs` on devnet           |
| Deployed in slot             | 517924537                                                          |
| Compared with devnet in slot | 536556655, all bytes equal                                         |
| Size                         | 990472 bytes                                                       |
| SHA-256                      | `f073c99e8ecae3a65de85dd2fd1cf143004dd0c077b948b1f1ed680ffa3882d9` |

Get it again:

```sh
solana program dump --url devnet J52dyXW3a6mkatvrQct3fo6dA9vqUtcsdBt5gGqrTBXs tests/fixtures/dvpn-devnet.so
sha256sum tests/fixtures/dvpn-devnet.so
```

Another hash means that the program was upgraded. Then the interface in `idl/` has to be compared too, and this table
gets the new slot, size and hash.

## distributor.so

`distributor.so` is the Sentinel distributor program. It is not on devnet, so it was built from its public source, twice
on two computers. Both files are equal in all bytes.

| What       | Value                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| Program    | `SentineLDistributor111111111111111111111111`                                                           |
| Source     | https://github.com/sentinel-official/sentinel-solana, commit `26de52407c5b722cfecad1772dcbeefd984ef6d0` |
| Built with | Solana 4.3.2 (its `cargo build-sbf` calls itself 4.4.0), platform tools v1.57, rustc 1.95.0             |
| Size       | 681472 bytes                                                                                            |
| SHA-256    | `5d5622f78dc54799d04575918dbd2fd58002ddb64a5891ed22502facef73a394`                                      |

Get it again, with the Solana 4.3.2 tools for Linux:

```sh
git clone https://github.com/sentinel-official/sentinel-solana upstream && cd upstream/sentinel-programs
git checkout 26de52407c5b722cfecad1772dcbeefd984ef6d0
cargo build-sbf --manifest-path programs/distributor/Cargo.toml -- --locked
sha256sum target/deploy/distributor.so
```
