const fs = require('fs');
const path = require('path');

const filesToPatch = [
  path.join(__dirname, '../public/signalsmith-stretch.js'),
  path.join(__dirname, '../node_modules/signalsmith-stretch/SignalsmithStretch.mjs'),
  path.join(__dirname, '../node_modules/signalsmith-stretch/SignalsmithStretch.js'),
];

const newConfigureImplementation = `configure() {
			const targetChannels = Math.max(1, Number(this.channels) || 2);
			const blockSamples = this.config.blockMs ? Math.round(this.config.blockMs/1000*sampleRate) : 0;
			const intervalSamples = this.config.blockMs ? Math.round((this.config.intervalMs || this.config.blockMs*0.25)/1000*sampleRate) : 0;
			const splitComputation = Boolean(this.config.splitComputation);
			const preset = this.config.preset || 'default';

			if (
				this.wasmConfigured &&
				this.lastChannels === targetChannels &&
				this.lastBlockSamples === blockSamples &&
				this.lastIntervalSamples === intervalSamples &&
				this.lastSplitComputation === splitComputation &&
				this.lastPreset === preset
			) {
				return;
			}

			this.lastChannels = targetChannels;
			this.lastBlockSamples = blockSamples;
			this.lastIntervalSamples = intervalSamples;
			this.lastSplitComputation = splitComputation;
			this.lastPreset = preset;
			this.wasmConfigured = true;
			this.configureCount = (this.configureCount || 0) + 1;

			if (this.config.blockMs) {
				this.wasmModule._configure(this.channels, blockSamples, intervalSamples, splitComputation);
				this.wasmModule._reset();
			} else if (this.config.preset == 'cheaper') {
				this.wasmModule._presetCheaper(this.channels, sampleRate);
			} else {
				this.wasmModule._presetDefault(this.channels, sampleRate);
			}
			this.updateBuffers();
			this.inputLatencySeconds = this.wasmModule._inputLatency()/sampleRate;
			this.outputLatencySeconds = this.wasmModule._outputLatency()/sampleRate;
		}

		updateBuffers() {`;

const newUpdateBuffersImplementation = `updateBuffers() {
			let wasmModule = this.wasmModule;
			// longer than one STFT block, so we can seek smoothly
			this.bufferLength = (wasmModule._inputLatency() + wasmModule._outputLatency());
			
			let lengthBytes = this.bufferLength*4;
			let bufferPointer = wasmModule._setBuffers(this.channels, this.bufferLength);
			this.buffersIn = [];
			this.buffersOut = [];
			for (let c = 0; c < this.channels; ++c) {
				this.buffersIn.push(bufferPointer + lengthBytes*c);
				this.buffersOut.push(bufferPointer + lengthBytes*(c + this.channels));
			}
			this.cachedMemoryBuffer = null;
			this.cachedInViews = null;
			this.cachedOutViews = null;
			this.cachedViewLength = 0;
		}

		ensureChannelViews(memory, blockSize) {
			if (
				this.cachedMemoryBuffer === memory &&
				this.cachedViewLength === blockSize &&
				this.cachedInViews &&
				this.cachedOutViews &&
				this.cachedInViews.length === this.channels &&
				this.cachedOutViews.length === this.channels
			) {
				return;
			}
			const inViews = new Array(this.channels);
			const outViews = new Array(this.channels);
			for (let c = 0; c < this.channels; ++c) {
				const inPtr = this.buffersIn[c];
				const outPtr = this.buffersOut[c];
				inViews[c] = inPtr !== undefined ? new Float32Array(memory, inPtr, blockSize) : null;
				outViews[c] = outPtr !== undefined ? new Float32Array(memory, outPtr, blockSize) : null;
			}
			this.cachedMemoryBuffer = memory;
			this.cachedViewLength = blockSize;
			this.cachedInViews = inViews;
			this.cachedOutViews = outViews;
		}

		`;

const newProcessImplementation = `process(inputList, outputList, parameters) {
			const diagnosticsEnabled = Boolean(this.diagnosticsEnabled);
			const tStart = diagnosticsEnabled && typeof performance !== 'undefined' ? performance.now() : 0;
			try {
				const outputs = outputList[0];
				if (!this.wasmReady) {
					for (let o = 0; o < outputList.length; o++) {
						const out = outputList[o];
						if (!out) continue;
						for (let c = 0; c < out.length; c++) {
							out[c]?.fill(0);
						}
					}
					return true;
				}
				if (!outputs || !outputs.length) return true;

				let outputTime = currentTime + this.outputLatencySeconds;
				while (this.timeMap.length > 1 && this.timeMap[1].output <= outputTime) {
					this.timeMap.shift();
				}
				let currentMapSegment = this.timeMap[0] || {};
				const isActive = Boolean(currentMapSegment.active);

				let wasmModule = this.wasmModule;
				let semitones = Number.isFinite(currentMapSegment.semitones) ? currentMapSegment.semitones : 0;
				let tonalityHz = Number.isFinite(currentMapSegment.tonalityHz) ? currentMapSegment.tonalityHz : 6000;

				const outChannelCount = outputs.length;
				if (outChannelCount > 0 && outChannelCount !== this.channels) {
					this.channels = outChannelCount;
					this.configure();
				}

				let outputBlockSize = outputs[0]?.length || 128;
				let inputs = inputList[0];
				const inLen = inputs ? inputs.length : 0;

				// Compute input RMS only when diagnostics listeners are active
				let inRms = 0;
				if (diagnosticsEnabled && inLen > 0) {
					let inSumSq = 0;
					let inSampleCount = 0;
					for (let c = 0; c < inLen; c++) {
						const ch = inputs[c];
						if (ch && ch.length > 0) {
							for (let i = 0; i < ch.length; i++) {
								const s = ch[i];
								inSumSq += s * s;
							}
							inSampleCount += ch.length;
						}
					}
					inRms = inSampleCount > 0 ? Math.sqrt(inSumSq / inSampleCount) : 0;
				}

				if (!isActive) {
					this.wasActive = false;
					for (let c = 0; c < outChannelCount; c++) {
						const channelBuffer = outputs[c];
						if (!channelBuffer) continue;
						const channel = inLen > 0 ? inputs[c % inLen] : null;
						if (channel && channel.length > 0) {
							channelBuffer.set(channel);
						} else {
							channelBuffer.fill(0);
						}
					}
				} else {
					if (!this.wasActive) {
						wasmModule._reset();
						this.wasActive = true;
						this.lastSemitones = NaN;
						this.lastTonalityHz = NaN;
						this.lastFormantSemitones = NaN;
						this.lastFormantCompensation = null;
						this.lastFormantBaseHz = NaN;
					}

					const formantSemitones = currentMapSegment.formantSemitones || 0;
					const formantCompensation = Boolean(currentMapSegment.formantCompensation);
					const formantBaseHz = currentMapSegment.formantBaseHz || 0;

					if (semitones !== this.lastSemitones || tonalityHz !== this.lastTonalityHz) {
						wasmModule._setTransposeSemitones(semitones, tonalityHz/sampleRate);
						this.lastSemitones = semitones;
						this.lastTonalityHz = tonalityHz;
					}
					if (formantSemitones !== this.lastFormantSemitones || formantCompensation !== this.lastFormantCompensation) {
						wasmModule._setFormantSemitones(formantSemitones, formantCompensation);
						this.lastFormantSemitones = formantSemitones;
						this.lastFormantCompensation = formantCompensation;
					}
					if (formantBaseHz !== this.lastFormantBaseHz) {
						wasmModule._setFormantBase(formantBaseHz/sampleRate);
						this.lastFormantBaseHz = formantBaseHz;
					}

					let memory = wasmModule.exports ? wasmModule.exports.memory.buffer : wasmModule.HEAP8.buffer;
					this.ensureChannelViews(memory, outputBlockSize);

					for (let c = 0; c < this.channels; c++) {
						const buffer = this.cachedInViews[c];
						if (!buffer) continue;
						const channelBuffer = inLen > 0 ? inputs[c % inLen] : null;
						if (channelBuffer && channelBuffer.length > 0) {
							buffer.set(channelBuffer);
						} else {
							buffer.fill(0);
						}
					}

					wasmModule._process(outputBlockSize, outputBlockSize);

					memory = wasmModule.exports ? wasmModule.exports.memory.buffer : wasmModule.HEAP8.buffer;
					if (memory !== this.cachedMemoryBuffer) {
						this.ensureChannelViews(memory, outputBlockSize);
					}
					for (let c = 0; c < outChannelCount; c++) {
						const channelBuffer = outputs[c];
						if (!channelBuffer) continue;
						const buffer = this.cachedOutViews[c];
						if (buffer) {
							channelBuffer.set(buffer);
						} else {
							channelBuffer.fill(0);
						}
					}
				}

				if (diagnosticsEnabled) {
					this.diagnosticsCounter = (this.diagnosticsCounter || 0) + 1;
					if (this.diagnosticsCounter >= 25) {
						this.diagnosticsCounter = 0;
						let outSumSq = 0;
						let outSampleCount = 0;
						for (let c = 0; c < outChannelCount; c++) {
							const ch = outputs[c];
							if (ch && ch.length > 0) {
								for (let i = 0; i < ch.length; i++) {
									const s = ch[i];
									outSumSq += s * s;
								}
								outSampleCount += ch.length;
							}
						}
						const outRms = outSampleCount > 0 ? Math.sqrt(outSumSq / outSampleCount) : 0;
						const procDuration = tStart > 0 && typeof performance !== 'undefined' ? performance.now() - tStart : 0;
						this.port.postMessage(['diagnostics', {
							inRms,
							outRms,
							active: isActive,
							semitones,
							tonalityHz,
							channels: this.channels,
							configureCount: this.configureCount || 0,
							procDurationMs: procDuration,
						}]);
					}
				}

				return true;
			} catch (err) {
				console.error('[SignalsmithStretch] process error:', err);
				try {
					this.port.postMessage(['workletError', {
						message: err?.message || String(err),
						stack: err?.stack,
					}]);
				} catch {}
				return true;
			}
		}
	}

	`;

filesToPatch.forEach((filePath) => {
  if (!fs.existsSync(filePath)) return;
  let content = fs.readFileSync(filePath, 'utf8');

  // Fix bare configure()
  if (content.includes('this.channels = outputList[0]?.length || 0;\n\t\t\t\tconfigure();')) {
    content = content.replace(
      'this.channels = outputList[0]?.length || 0;\n\t\t\t\tconfigure();',
      'this.channels = outputList[0]?.length || 0;\n\t\t\t\tthis.configure();'
    );
  }

  // Fix outputTime check
  if (content.includes("let outputTime = ('outputTime' in objIn) ? objIn.outputTime : currentTime;")) {
    content = content.replace(
      "let outputTime = ('outputTime' in objIn) ? objIn.outputTime : currentTime;",
      "let outputTime = ('outputTime' in objIn) ? objIn.outputTime : ('output' in objIn) ? objIn.output : currentTime;"
    );
  }

  // Add setDiagnostics remote method so RMS & postMessage only run when subscribed
  if (!content.includes('setDiagnostics:')) {
    const addBuffersEnd = `addBuffers: sampleBuffers => {\n\t\t\t\t\tsampleBuffers = [].concat(sampleBuffers);\n\t\t\t\t\tthis.audioBuffers.push(sampleBuffers);\n\t\t\t\t\tlet length = sampleBuffers[0].length;\n\t\t\t\t\tthis.audioBuffersEnd += length;\n\t\t\t\t\treturn this.audioBuffersEnd/sampleRate;\n\t\t\t\t}`;
    if (content.includes(addBuffersEnd)) {
      content = content.replace(
        addBuffersEnd,
        `${addBuffersEnd},\n\t\t\t\tsetDiagnostics: enabled => {\n\t\t\t\t\tthis.diagnosticsEnabled = Boolean(enabled);\n\t\t\t\t}`
      );
    }
  }

  // Replace configure implementation with idempotent version
  const configStart = 'configure() {';
  const configEnd = 'updateBuffers() {';
  const cIdxStart = content.indexOf(configStart);
  const cIdxEnd = content.indexOf(configEnd);
  if (cIdxStart !== -1 && cIdxEnd !== -1 && cIdxEnd > cIdxStart) {
    content = content.slice(0, cIdxStart) + newConfigureImplementation + content.slice(cIdxEnd + configEnd.length);
  }

  // Replace updateBuffers + process implementation
  const uIdxStart = content.indexOf('updateBuffers() {');
  const pIdxStart = content.indexOf('process(inputList, outputList, parameters) {');
  if (uIdxStart !== -1 && pIdxStart !== -1 && pIdxStart > uIdxStart) {
    content = content.slice(0, uIdxStart) + newUpdateBuffersImplementation + content.slice(pIdxStart);
  }

  // Replace process implementation
  const targetStart = 'process(inputList, outputList, parameters) {';
  const targetEnd = 'registerProcessor(audioNodeKey, WasmProcessor);';
  const idxStart = content.indexOf(targetStart);
  const idxEnd = content.indexOf(targetEnd);

  if (idxStart !== -1 && idxEnd !== -1) {
    content = content.slice(0, idxStart) + newProcessImplementation + content.slice(idxEnd);
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`[Patch] Successfully patched ${path.basename(filePath)}`);
  }
});
