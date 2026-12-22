(function () {
    const toggleButton = document.getElementById('cameraToggle');
    const cameraPanel = document.getElementById('cameraPanel');
    const cameraStatus = document.getElementById('cameraStatus');
    const confidenceStatus = document.getElementById('cameraConfidence');
    const video = document.getElementById('emotionVideo');
    const canvas = document.getElementById('emotionOverlay');
    const viewport = document.getElementById('cameraViewport');
    const startButton = document.getElementById('startCamera');
    const stopButton = document.getElementById('stopCamera');
    const useEmotionButton = document.getElementById('useDetectedEmotion');
    const form = video && video.closest('form');

    if (!toggleButton || !cameraPanel || !form) {
        return;
    }

    const modelUrl = 'https://cdn.jsdelivr.net/gh/justadudewhohacks/face-api.js@0.22.2/weights';
    const expressionLabels = {
        happy: 'Senang',
        sad: 'Sedih',
        angry: 'Marah',
        fearful: 'Cemas',
        neutral: 'Tenang',
        surprised: 'Terkejut',
        disgusted: 'Jijik'
    };

    let stream = null;
    let detectionTimer = null;
    let modelLoadPromise = null;
    let modelsLoaded = false;
    let activeDetection = null;
    let cameraStarting = false;
    let startupId = 0;

    function setStatus(message) {
        cameraStatus.textContent = message;
    }

    function clearOverlay() {
        const context = canvas.getContext('2d');
        context.clearRect(0, 0, canvas.width, canvas.height);
    }

    function stopCamera() {
        startupId += 1;
        window.clearTimeout(detectionTimer);
        detectionTimer = null;
        activeDetection = null;

        if (stream) {
            stream.getTracks().forEach(function (track) {
                track.stop();
            });
            stream = null;
        }

        video.pause();
        video.srcObject = null;
        viewport.hidden = true;
        startButton.disabled = false;
        stopButton.disabled = true;
        useEmotionButton.disabled = true;
        clearOverlay();
    }

    function loadModels() {
        if (!window.faceapi) {
            return Promise.reject(new Error('Pustaka deteksi wajah tidak berhasil dimuat.'));
        }

        if (!modelLoadPromise) {
            modelLoadPromise = Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(modelUrl),
                faceapi.nets.faceExpressionNet.loadFromUri(modelUrl)
            ]).then(function () {
                modelsLoaded = true;
            });
        }

        return modelLoadPromise;
    }

    function drawDetection(result, label, confidence) {
        const context = canvas.getContext('2d');
        const box = result.detection.box;
        const caption = label + ' ' + Math.round(confidence * 100) + '%';
        const captionHeight = 28;
        const captionY = Math.max(0, box.y - captionHeight);

        context.strokeStyle = '#22c55e';
        context.lineWidth = Math.max(2, canvas.width / 320);
        context.strokeRect(box.x, box.y, box.width, box.height);
        context.font = 'bold ' + Math.max(14, canvas.width / 38) + 'px sans-serif';
        const textWidth = context.measureText(caption).width;
        context.fillStyle = '#16a34a';
        context.fillRect(box.x, captionY, textWidth + 16, captionHeight);
        context.fillStyle = '#ffffff';
        context.fillText(caption, box.x + 8, captionY + 19);
    }

    async function detectFrame() {
        if (!stream) {
            return;
        }
        if (video.readyState < 2) {
            detectionTimer = window.setTimeout(detectFrame, 100);
            return;
        }

        try {
            const results = await faceapi
                .detectAllFaces(video, new faceapi.TinyFaceDetectorOptions({
                    inputSize: 224,
                    scoreThreshold: 0.5
                }))
                .withFaceExpressions();

            const width = video.videoWidth;
            const height = video.videoHeight;
            if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width;
                canvas.height = height;
                viewport.style.aspectRatio = width + ' / ' + height;
            }
            clearOverlay();
            results.forEach(function (result) {
                const best = Object.entries(result.expressions)
                    .sort(function (first, second) {
                        return second[1] - first[1];
                    })[0];
                const label = expressionLabels[best[0]];
                if (label) {
                    drawDetection(result, label, best[1]);
                }
            });

            if (results.length === 0) {
                activeDetection = null;
                useEmotionButton.disabled = true;
                confidenceStatus.textContent = '';
                setStatus('Wajah belum terdeteksi. Pastikan wajah terlihat jelas dan mendapat pencahayaan cukup.');
            } else if (results.length > 1) {
                activeDetection = null;
                useEmotionButton.disabled = true;
                confidenceStatus.textContent = '';
                setStatus('Terdeteksi lebih dari satu wajah. Pastikan hanya wajah Anda yang terlihat.');
            } else {
                const result = results[0];
                const bestExpression = Object.entries(result.expressions)
                    .sort(function (first, second) {
                        return second[1] - first[1];
                    })[0];
                const emotion = expressionLabels[bestExpression[0]];

                if (!emotion) {
                    activeDetection = null;
                    useEmotionButton.disabled = true;
                    setStatus('Ekspresi ini belum memiliki kategori yang dapat dicatat.');
                } else {
                    activeDetection = {
                        emotion: emotion,
                        confidence: bestExpression[1]
                    };
                    useEmotionButton.disabled = false;
                    setStatus('Ekspresi terdeteksi: ' + emotion + '. Periksa hasilnya sebelum digunakan.');
                    confidenceStatus.textContent = 'Skor model saat ini: ' + Math.round(bestExpression[1] * 100) + '%';
                }
            }
        } catch (error) {
            console.error('Emotion detection failed:', error);
            stopCamera();
            setStatus('Analisis kamera terhenti. Muat ulang halaman atau coba mulai kamera kembali.');
            return;
        }

        detectionTimer = window.setTimeout(detectFrame, 150);
    }

    async function startCamera() {
        if (cameraStarting || stream) {
            return;
        }

        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
            setStatus('Browser ini tidak mendukung kamera. Gunakan localhost atau HTTPS dengan browser terbaru.');
            return;
        }

        cameraStarting = true;
        const requestId = ++startupId;
        startButton.disabled = true;
        confidenceStatus.textContent = '';
        setStatus('Memuat model deteksi ekspresi…');

        try {
            await loadModels();
            if (requestId !== startupId || cameraPanel.hidden) {
                return;
            }
            setStatus('Meminta izin kamera…');
            const requestedStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: 'user' },
                audio: false
            });
            if (requestId !== startupId || cameraPanel.hidden) {
                requestedStream.getTracks().forEach(function (track) {
                    track.stop();
                });
                return;
            }
            stream = requestedStream;
            video.srcObject = stream;
            viewport.hidden = false;
            await video.play();
            if (requestId !== startupId || cameraPanel.hidden || !stream) {
                return;
            }

            stopButton.disabled = false;
            setStatus('Kamera aktif. Sedang mendeteksi ekspresi…');
            detectFrame();
        } catch (error) {
            stopCamera();
            console.error('Camera startup failed:', error);

            if (!modelsLoaded) {
                modelLoadPromise = null;
                setStatus('Model deteksi gagal dimuat dari CDN. Periksa koneksi internet lalu coba lagi.');
            } else if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
                setStatus('Izin kamera ditolak. Izinkan akses kamera di browser lalu tekan “Mulai Kamera” lagi.');
            } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
                setStatus('Kamera tidak ditemukan. Sambungkan atau aktifkan kamera, lalu coba lagi.');
            } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
                setStatus('Kamera sedang digunakan aplikasi lain atau tidak dapat dibuka. Tutup aplikasi tersebut lalu coba lagi.');
            } else {
                setStatus('Kamera tidak dapat dimulai. Pastikan izin kamera aktif dan halaman dibuka melalui localhost atau HTTPS.');
            }
        } finally {
            cameraStarting = false;
            startButton.disabled = Boolean(stream);
        }
    }

    toggleButton.addEventListener('click', function () {
        const isOpening = cameraPanel.hidden;
        cameraPanel.hidden = !isOpening;
        toggleButton.setAttribute('aria-expanded', String(isOpening));

        if (isOpening) {
            setStatus('Memuat model deteksi ekspresi…');
            loadModels().then(function () {
                if (!cameraPanel.hidden && !stream) {
                    setStatus('Model siap. Tekan “Mulai Kamera” untuk mengaktifkan webcam.');
                }
            }).catch(function (error) {
                console.error('Emotion models failed to load:', error);
                modelLoadPromise = null;
                if (!cameraPanel.hidden) {
                    setStatus('Model deteksi gagal dimuat dari CDN. Periksa koneksi internet lalu coba lagi.');
                }
            });
        } else {
            stopCamera();
            confidenceStatus.textContent = '';
            setStatus('Kamera dihentikan. Tekan “Mulai Kamera” untuk memulai kembali.');
        }
    });

    startButton.addEventListener('click', startCamera);
    stopButton.addEventListener('click', function () {
        stopCamera();
        confidenceStatus.textContent = '';
        setStatus('Kamera dihentikan.');
    });

    useEmotionButton.addEventListener('click', function () {
        if (!activeDetection) {
            return;
        }

        const selectedInput = Array.from(form.querySelectorAll('input[name="emotionType"]'))
            .find(function (input) {
                return input.value === activeDetection.emotion;
            });

        if (!selectedInput) {
            setStatus('Kategori emosi tidak tersedia pada formulir. Silakan pilih emosi secara manual.');
            return;
        }

        const selection = activeDetection;
        selectedInput.checked = true;
        selectedInput.dispatchEvent(new Event('change', { bubbles: true }));
        confidenceStatus.textContent = 'Dipilih: ' + selection.emotion + ' — skor model ' +
            Math.round(selection.confidence * 100) + '%. Anda tetap dapat mengubah pilihan dan menambahkan catatan.';
        stopCamera();
        setStatus('Emosi sudah dipilih. Tambahkan catatan jika diperlukan, lalu tekan “Simpan”.');
    });

    form.addEventListener('submit', stopCamera);
    window.addEventListener('pagehide', stopCamera);
    window.addEventListener('beforeunload', stopCamera);
    document.addEventListener('visibilitychange', function () {
        if (document.hidden && (stream || cameraStarting)) {
            stopCamera();
            confidenceStatus.textContent = '';
            setStatus('Kamera dihentikan saat halaman tidak aktif.');
        }
    });
})();
