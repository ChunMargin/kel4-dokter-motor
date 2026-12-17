# Documentation

[Bahasa Indonesia](README.md) | English

Project documentation is organized by component so usage guides, diagrams, and firmware references are easy to find.

| Document | Contents |
|---|---|
| [Main README](../README.en.md) | System overview, quick start, configuration, usage, Firestore schema, deployment, security, and troubleshooting |
| [System flow diagram](diagrams/system-flow.svg) | Sensor/simulation firmware → Firestore → dashboard → diagnosis workflow |
| [Local LLM server](LLAMA_SERVER_SETUP.en.md) | Setup and verification for `llama.cpp`, Ollama, or LM Studio |
| [ESP32-S3 firmware](../firmware%20esp32-s3/README.en.md) | Comparison of both firmware projects and general setup |
| [Real-sensor firmware](../firmware%20esp32-s3/Data%20Real-with%20sensor/README.en.md) | Wiring, sensors, sampling, Serial commands, and cloud upload |
| [Simulation firmware](../firmware%20esp32-s3/Simulate-tanpa%20sensor/README.en.md) | Data scenarios, Serial controls, aggregation, and Firestore upload |

Each main guide is available in Bahasa Indonesia and English. Use `secrets.example.h` for local setup; never place credentials in documentation or commits.

