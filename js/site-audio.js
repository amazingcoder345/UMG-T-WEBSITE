"use strict";

const soundtrack = document.getElementById("soundtrackAudio");
const soundtrackToggle = document.getElementById("soundtrackToggle");
const soundtrackLabel = document.getElementById("soundtrackLabel");
const soundtrackVolume = 0.32;
const fadeDuration = 800;
const activeVideos = new Set();
let soundtrackEnabled = false;
let fadeFrame = 0;
let fadeVersion = 0;
let soundtrackStartPromise;

function updateSoundtrackButton() {
  soundtrackToggle.setAttribute("aria-pressed", String(soundtrackEnabled));
  soundtrackToggle.setAttribute("aria-label", soundtrackEnabled ? "Turn soundtrack off" : "Play soundtrack");
  soundtrackLabel.textContent = soundtrackEnabled ? "Music on" : "Play soundtrack";
  soundtrackToggle.classList.toggle("is-on", soundtrackEnabled);
}

function fadeSoundtrackTo(target, pauseWhenSilent = false) {
  const version = ++fadeVersion;
  window.cancelAnimationFrame(fadeFrame);
  const startVolume = soundtrack.volume;
  const startTime = performance.now();

  function step(now) {
    const progress = Math.min((now - startTime) / fadeDuration, 1);
    soundtrack.volume = startVolume + (target - startVolume) * progress;
    if (progress < 1) {
      fadeFrame = window.requestAnimationFrame(step);
    } else if (pauseWhenSilent && version === fadeVersion && !soundtrackEnabled) {
      soundtrack.pause();
    }
  }

  fadeFrame = window.requestAnimationFrame(step);
}

function refreshSoundtrackVolume() {
  if (soundtrackEnabled) fadeSoundtrackTo(activeVideos.size ? 0 : soundtrackVolume);
}

function setVideoPlaying(video, isPlaying) {
  if (isPlaying) {
    activeVideos.add(video);
  } else {
    activeVideos.delete(video);
  }
  refreshSoundtrackVolume();
}

function startSoundtrack() {
  if (soundtrackEnabled) return Promise.resolve(true);
  if (soundtrackStartPromise) return soundtrackStartPromise;

  soundtrack.volume = 0;
  soundtrackLabel.textContent = "Starting soundtrack...";
  soundtrackStartPromise = soundtrack.play()
    .then(() => {
      soundtrackEnabled = true;
      updateSoundtrackButton();
      refreshSoundtrackVolume();
      document.removeEventListener("pointerdown", startAfterInteraction, true);
      document.removeEventListener("keydown", startAfterInteraction, true);
      return true;
    })
    .catch((error) => {
      updateSoundtrackButton();
      soundtrackLabel.textContent = "Tap anywhere to start music";
      if (error.name !== "NotAllowedError") {
        console.error("Could not start the soundtrack.", error);
      }
      return false;
    })
    .finally(() => {
      soundtrackStartPromise = null;
    });

  return soundtrackStartPromise;
}

function startAfterInteraction(event) {
  if (soundtrackToggle.contains(event.target)) return;
  void startSoundtrack();
}

soundtrackToggle.addEventListener("click", () => {
  if (soundtrackEnabled) {
    soundtrackEnabled = false;
    updateSoundtrackButton();
    fadeSoundtrackTo(0, true);
    return;
  }

  void startSoundtrack();
});

soundtrack.addEventListener("error", () => {
  soundtrackEnabled = false;
  updateSoundtrackButton();
  soundtrackLabel.textContent = "Soundtrack unavailable";
  document.removeEventListener("pointerdown", startAfterInteraction, true);
  document.removeEventListener("keydown", startAfterInteraction, true);
  console.error("The soundtrack file could not be loaded.", soundtrack.error);
});

document.addEventListener("pointerdown", startAfterInteraction, true);
document.addEventListener("keydown", startAfterInteraction, true);
void startSoundtrack();

document.querySelectorAll("video[data-audio-aware]").forEach((video) => {
  video.addEventListener("play", () => setVideoPlaying(video, true));
  video.addEventListener("pause", () => setVideoPlaying(video, false));
  video.addEventListener("ended", () => setVideoPlaying(video, false));
  video.addEventListener("error", () => setVideoPlaying(video, false));
});

function initializeYouTubePlayers() {
  document.querySelectorAll("iframe[data-audio-aware]").forEach((iframe) => {
    new window.YT.Player(iframe, {
      events: {
        onStateChange(event) {
          setVideoPlaying(
            event.target,
            event.data === window.YT.PlayerState.PLAYING ||
              event.data === window.YT.PlayerState.BUFFERING
          );
        },
        onError(event) {
          setVideoPlaying(event.target, false);
          console.error("The YouTube player reported an error.", event.data);
        }
      }
    });
  });
}

const youtubeFrames = document.querySelectorAll("iframe[data-audio-aware]");
if (youtubeFrames.length) {
  youtubeFrames.forEach((iframe) => {
    const url = new URL(iframe.src);
    url.searchParams.set("enablejsapi", "1");
    if (window.location.origin !== "null") {
      url.searchParams.set("origin", window.location.origin);
    }
    iframe.src = url.toString();
  });

  if (window.YT && window.YT.Player) {
    initializeYouTubePlayers();
  } else {
    const previousReadyHandler = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (typeof previousReadyHandler === "function") previousReadyHandler();
      initializeYouTubePlayers();
    };

    const youtubeApi = document.createElement("script");
    youtubeApi.src = "https://www.youtube.com/iframe_api";
    youtubeApi.onerror = () => {
      console.error("The YouTube API failed to load; soundtrack fading won't track YouTube playback.");
    };
    document.head.appendChild(youtubeApi);
  }
}
