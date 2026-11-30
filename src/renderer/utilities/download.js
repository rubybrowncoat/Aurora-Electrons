// Saves text as a file through a download, as the app's JSON exports do (the preferences bundle of Settings, a custom page): the browser or Electron asks where, or puts it in the downloads folder.
export const downloadText = (text, name, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const link = document.createElement('a')

  link.href = url
  link.download = name
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
