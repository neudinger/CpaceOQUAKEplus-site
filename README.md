# CPaceOQUAKE+ browser exchange

The walkthrough runs the draft-04 initiator and responder in separate Web Workers. Each worker loads its own Zig WebAssembly module. A private browser channel carries the registration record, account lookup, login context, and five handshake messages between them. The 3D scene displays the direction, measured size, and result of each transfer.

## Run locally

Install Zig 0.17.0 or ZVM. From the site directory, build the browser bindings and serve the site.

```sh
./build.sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [the walkthrough](http://127.0.0.1:8080/). The script fetches the pinned public CpaceOQUAKEplus revision and installs both Wasm binaries and their JavaScript bindings under `wasm/`. Use a local library checkout to test unpublished changes.

```sh
CPACE_SOURCE_DIR=../CpaceOQUAKEplus ./build.sh
```

Choose a demo user ID and register with an invented password. To sign in, use the same ID and password. An unknown ID stops at the account lookup. A wrong password stops when the initiator processes `msg4`. A successful login completes when the responder verifies `msg5`. Select **Step** for individual deliveries or **Auto** for continuous playback. Selecting a completed transfer replays its animation using the recorded metadata. Resetting or reloading discards the in-memory registration.

## License

The site code is licensed under the [European Union Public Licence, version 1.2](LICENSE) (EUPL-1.2). The bundled Three.js distribution is licensed under the [MIT License](vendor/three-LICENSE.txt).
