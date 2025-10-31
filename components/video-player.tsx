"use client"

import { useEffect, useRef, useState } from "react"
import { Play, Pause, Volume2, VolumeX, Maximize, Minimize, RotateCcw, Settings } from "lucide-react"

interface VideoPlayerProps {
  src: string
  poster?: string
  autoPlay?: boolean
  muted?: boolean
  isLive?: boolean
  fit?: "contain" | "cover"
}

export default function VideoPlayer({
  src,
  poster,
  autoPlay = true,
  muted = false,
  isLive = true,
  fit = "contain",
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const hlsRef = useRef<any>(null)

  const [playing, setPlaying] = useState(autoPlay)
  const [volume, setVolume] = useState(1)
  const [fullscreen, setFullscreen] = useState(false)
  const [loading, setLoading] = useState(true)
  const [loaded, setLoaded] = useState(false)
  const [error, setError] = useState(false)
  const [quality, setQuality] = useState<string>("Auto")
  const [availableQualities, setAvailableQualities] = useState<string[]>([])
  const [showQualityMenu, setShowQualityMenu] = useState(false)

  // 🧩 Load saved volume
  useEffect(() => {
    const savedVolume = localStorage.getItem("player-volume")
    const savedMuted = localStorage.getItem("player-muted")
    if (savedVolume) setVolume(parseFloat(savedVolume))
    if (savedMuted === "true" && videoRef.current)
      videoRef.current.muted = true
  }, [])

  // 🧩 Save volume automatically
  useEffect(() => {
    localStorage.setItem("player-volume", volume.toString())
    localStorage.setItem("player-muted", (volume === 0).toString())
  }, [volume])

  // 💬 Stream offline timeout
  useEffect(() => {
    if (loaded) return
    const timer = setTimeout(() => {
      if (!loaded) {
        setError(true)
        setLoading(false)
      }
    }, 10000)
    return () => clearTimeout(timer)
  }, [loaded])

  // 🎥 Initialize HLS
  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return
    setLoading(true)
    setLoaded(false)
    setError(false)

    import("hls.js").then((HlsModule) => {
      const Hls = HlsModule.default
      const streamUrl = src.startsWith("/api/proxy")
        ? decodeURIComponent(src.split("url=")[1] || "")
        : src

      if (Hls.isSupported()) {
        const hls = new Hls({
          enableWorker: true,
          lowLatencyMode: true,
          liveSyncDuration: 2,
          maxBufferLength: 10,
          backBufferLength: 5,
          capLevelToPlayerSize: true,
        })
        hlsRef.current = hls

        hls.loadSource(streamUrl)
        hls.attachMedia(video)

        hls.on(Hls.Events.MANIFEST_PARSED, (_, data) => {
          if (data?.levels?.length) {
            const levels = data.levels.map((l: any) => `${l.height}p`).reverse()
            setAvailableQualities(["Auto", ...levels])
            const highest = Math.max(...data.levels.map((l: any) => l.height))
            setQuality(`Auto (${highest}p)`)
          }

          video.play()
            .then(() => {
              const handleLoaded = () => {
                setLoading(false)
                setLoaded(true)
                video.removeEventListener("playing", handleLoaded)
                video.removeEventListener("canplay", handleLoaded)
                video.removeEventListener("timeupdate", handleLoaded)
              }
              video.addEventListener("playing", handleLoaded)
              video.addEventListener("canplay", handleLoaded)
              video.addEventListener("timeupdate", handleLoaded)
            })
            .catch(() => {
              video.muted = true
              video.play().catch(() => setPlaying(false))
            })
        })

        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal) {
            console.warn("HLS Fatal Error:", data)
            setError(true)
            setLoading(false)
          }
        })

        return () => hls.destroy()
      } else if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = streamUrl
        video.addEventListener("loadedmetadata", () => {
          video.play().then(() => setLoaded(true))
        })
      }
    })
  }, [src, autoPlay])

  // ⚙️ Controls
  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play()
      setPlaying(true)
    } else {
      video.pause()
      setPlaying(false)
    }
  }

  const toggleMute = () => {
    const newVolume = volume === 0 ? 1 : 0
    setVolume(newVolume)
    if (videoRef.current) videoRef.current.muted = newVolume === 0
  }

  const retryStream = () => {
    setError(false)
    setLoading(true)
    setLoaded(false)
    if (videoRef.current) videoRef.current.load()
  }

  // 🖥️ Fullscreen
  const toggleFullscreen = async () => {
    const container = videoRef.current?.parentElement
    const video = videoRef.current
    const hls = hlsRef.current
    if (!container || !video || !hls) return

    try {
      if (!document.fullscreenElement) {
        if (hls.media) hls.stopLoad()
        video.style.willChange = "transform"
        video.style.transform = "translateZ(0)"
        video.style.pointerEvents = "none"
        await new Promise(requestAnimationFrame)
        await container.requestFullscreen()
        setFullscreen(true)
        setTimeout(() => {
          hls.startLoad()
          video.play().catch(() => {})
          video.style.pointerEvents = ""
        }, 300)
      } else {
        await document.exitFullscreen()
        setFullscreen(false)
        hls.startLoad()
      }
    } catch (err) {
      console.warn("Fullscreen error:", err)
    }
  }

  // 🧠 Quality change (بدون تشنج)
  const handleQualityChange = (selected: string) => {
    const hls = hlsRef.current
    const video = videoRef.current
    if (!hls || !video) return

    setShowQualityMenu(false)

    if (selected === "Auto") {
      hls.nextLevel = -1
      hls.loadLevel = -1
      hls.currentLevel = -1
      setQuality("Auto")
      return
    }

    const levelIndex = hls.levels.findIndex((l: any) => `${l.height}p` === selected)
    if (levelIndex === -1) return

    hls.stopLoad()
    const currentTime = video.currentTime
    hls.nextLevel = levelIndex
    hls.loadLevel = levelIndex
    hls.currentLevel = levelIndex

    setTimeout(() => {
      hls.startLoad()
      try {
        video.currentTime = currentTime
        video.play().catch(() => {})
      } catch {}
    }, 200)

    setQuality(selected)
  }

  useEffect(() => {
    const handleExit = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener("fullscreenchange", handleExit)
    return () => document.removeEventListener("fullscreenchange", handleExit)
  }, [])

  return (
    <div className="relative w-full h-full bg-black rounded-lg overflow-hidden group">
      {/* 🎬 Video */}
      <video
        ref={videoRef}
        poster={poster}
        className={`w-full h-full object-${fit} transition-opacity duration-700 ${
          loaded ? "opacity-100" : "opacity-0"
        }`}
        playsInline
        muted={volume === 0}
        controls={false}
        autoPlay={autoPlay}
      />

      {/* ⏳ Loader / Error */}
      {!error ? (
        <div
          className={`absolute inset-0 flex flex-col items-center justify-center bg-black text-gray-300 z-10 transition-opacity duration-700 ${
            loaded ? "opacity-0 pointer-events-none" : "opacity-100"
          }`}
        >
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-cyan-400 border-t-transparent mb-4"></div>
          <span className="text-sm font-medium">Loading stream...</span>
        </div>
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/90 text-gray-300 z-10">
          <span className="text-lg font-semibold mb-4 text-red-500">Stream Offline</span>
          <button
            onClick={retryStream}
            className="flex items-center gap-2 bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg transition"
          >
            <RotateCcw size={16} />
            Retry
          </button>
        </div>
      )}

      {/* 🎛 Controls */}
      <div className="absolute bottom-0 left-0 right-0 flex items-center justify-between px-4 py-2 bg-black/40 backdrop-blur-sm text-white text-sm opacity-0 group-hover:opacity-100 transition-opacity duration-500">
        <div className="flex items-center gap-3">
          <button onClick={togglePlay} className="hover:scale-110 transition-transform">
            {playing ? <Pause size={18} /> : <Play size={18} />}
          </button>
          <button onClick={toggleMute} className="hover:scale-110 transition-transform">
            {volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          {isLive && (
            <div className="flex items-center gap-1 ml-2">
              <span className="bg-red-600 rounded-full w-2 h-2 animate-pulse"></span>
              <span className="uppercase font-semibold text-xs tracking-widest">LIVE</span>
            </div>
          )}
        </div>

        <div className="relative flex items-center gap-3">
          <button onClick={() => setShowQualityMenu(!showQualityMenu)} className="hover:scale-110 transition-transform relative">
            <Settings size={18} />
          </button>

          {showQualityMenu && (
            <div className="absolute bottom-8 right-0 bg-black/80 border border-gray-700 rounded-lg text-xs p-2 w-24 flex flex-col z-20">
              {availableQualities.map((q) => (
                <button
                  key={q}
                  onClick={() => handleQualityChange(q)}
                  className={`px-2 py-1 text-left rounded hover:bg-gray-700 ${
                    q === quality ? "text-cyan-400 font-semibold" : "text-gray-300"
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          <span className="text-xs text-gray-300">{quality}</span>
          <button onClick={toggleFullscreen} className="hover:scale-110 transition-transform">
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
          </button>
        </div>
      </div>
    </div>
  )
}
