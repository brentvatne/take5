Pod::Spec.new do |s|
  s.name           = 'Take5Midi'
  s.version        = '1.0.0'
  s.summary        = 'Read-only Core MIDI transport for the Sequential Take 5'
  s.description    = 'Enumerates endpoints, sends only read-only Take 5 requests, and forwards received MIDI 1.0 UMP words.'
  s.author         = ''
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '18.0' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = "**/*.{h,m,mm,swift}"
end
