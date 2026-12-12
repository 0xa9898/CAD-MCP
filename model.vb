Option Strict Off
Imports System
Imports System.IO
Imports System.Globalization
Imports System.Collections.Generic
Imports NXOpen
Imports NXOpen.UF

Module Model
    Public Sub Main()
        Dim folder As String = Environment.GetEnvironmentVariable("MCP_RUN_DIR")
        Try
            Dim nx As Session = Session.GetSession()
            Dim uf As UFSession = UFSession.GetUFSession()
            Dim src As String = Environment.GetEnvironmentVariable("MCP_PART")
            Dim p As Part
            If String.IsNullOrEmpty(src) Then
                src = Path.Combine(folder, "model.prt")
                p = nx.Parts.NewDisplay(src, Part.Units.Millimeters)
                Dim feat As Tag = Tag.Null
                ' FEATURES
            Else
                Dim loaded As PartLoadStatus = Nothing
                p = nx.Parts.OpenDisplay(src, loaded)
                loaded.Dispose()
                ' EDIT COPY
            End If
            If String.IsNullOrEmpty(Environment.GetEnvironmentVariable("MCP_PART")) OrElse Environment.GetEnvironmentVariable("MCP_EDIT_COPY")="1" Then
                p.ModelingViews.WorkView.Fit()
                Using saved As PartSaveStatus = p.Save(BasePart.SaveComponents.False, BasePart.CloseAfterSave.False)
                    If saved.NumberUnsavedParts > 0 Then Throw New Exception("Unsaved parts")
                End Using
            End If
            Using report As New StreamWriter(Path.Combine(folder, "summary.txt"))
                report.WriteLine("Units: " & p.PartUnits.ToString())
                Dim count As Integer = 0
                For Each b As Body In p.Bodies
                    count += 1
                    Dim bounds(5) As Double
                    uf.Modl.AskBoundingBox(b.Tag, bounds)
                    report.WriteLine("Body {0} solid={1} faces={2}", count, b.IsSolidBody, b.GetFaces().Length)
                    report.WriteLine("Bounds: {0} {1} {2} to {3} {4} {5}", bounds(0), bounds(1), bounds(2), bounds(3), bounds(4), bounds(5))
                Next
                report.WriteLine("Bodies: " & count)
            End Using
            Dim config As String = Environment.GetEnvironmentVariable("MCP_STEP")
            If Not String.IsNullOrEmpty(config) Then
                Dim writer As Step214Creator = nx.DexManager.CreateStep214Creator()
                writer.SettingsFile = config
                writer.ExportFrom = Step214Creator.ExportFromOption.ExistingPart
                writer.ExportSelectionBlock.SelectionScope = ObjectSelector.Scope.EntirePart
                writer.LayerMask = "1-256"
                writer.FileSaveFlag = False
                writer.InputFile = src
                writer.OutputFile = Path.Combine(folder, "model.stp")
                writer.ObjectTypes.Solids = True
                If Environment.GetEnvironmentVariable("MCP_SHEETS") = "1" Then writer.ObjectTypes.Surfaces = True
                writer.ProcessHoldFlag = True
                writer.Commit()
                writer.Destroy()
            End If
        Catch ex As Exception
            File.WriteAllText(Path.Combine(folder, "failure.txt"), ex.ToString())
        End Try
    End Sub
End Module
